import { measureCall } from "./usage";
import OpenAI from "openai";
import {
  AssistantAnswer,
  AssistantContext,
  IAssistantAgent,
  ToolCallRecord,
} from "../../domain/services/IAssistantAgent";
import { IFinancialDataTools } from "../../domain/services/IFinancialDataTools";
import { IAssistantWriteTools } from "../../domain/services/IAssistantWriteTools";
import { buildOpenAiTools, runAssistantTool } from "./assistantTools";
import { findUngroundedAmounts } from "./groundingCheck";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";

export class OpenAiAssistantAgent implements IAssistantAgent {
  private client: OpenAI;
  constructor(
    private readonly tools: IFinancialDataTools,
    private readonly writes: IAssistantWriteTools | null = null,
    apiKey = env.OPENAI_API_KEY,
    private readonly model = env.OPENAI_PARSER_MODEL,
  ) {
    this.client = new OpenAI({ apiKey, maxRetries: 0 });
  }
  async answer(
    question: string,
    ctx: AssistantContext,
  ): Promise<AssistantAnswer> {
    const startedAt = Date.now();
    const categories = await this.tools.getCategories(ctx.userId);
    const categoryNames = categories.categories.map((c) => c.name);
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      {
        role: "system",
        content: `You are Blipko, a budgeting assistant in a Telegram chat. The user follows a 50/30/20 budget (NEEDS 50%, WANTS 30%, SAVINGS 20%) on a payday-based cycle.

User context:
- Currency: ${ctx.currency} (keep the currency formatting returned by tools)
- Today: ${ctx.today}
- Current cycle: ${ctx.period.start} to ${ctx.period.end} (day ${ctx.period.day} of ${ctx.period.daysInPeriod}, ${ctx.period.remainingDays} left)
- Payday: day ${ctx.payday} of the month
- Expected monthly income: ${ctx.monthlyIncome}

How to answer:
- Every figure you state must appear in a tool result from this conversation. Copy the tool's formatted amounts exactly — do not re-round, re-format, or combine them.
- Do not calculate. Differences, totals, per-day figures and yes/no verdicts all have a tool that returns them already decided. If you find yourself about to do arithmetic, you are using the wrong tool.
- Dates you send to tools are YYYY-MM-DD in the user's local time and the end date is INCLUSIVE. Resolve "yesterday"/"last week"/"this month" against today's date above.
- Honour a "note" on a tool result. An empty result means nothing was logged — never report that as zero spent.
- On { "ok": false }, read the error and retry with corrected arguments. Never present a failed call as data.
- Say which window your numbers cover; the tools echo back the range they used.
- If the tools cannot answer the question, say so plainly rather than estimating.

Questions about Blipko itself — what you can do, how something works, how it helps them, who built it, where the dashboard is — are in scope. Answer them with get_product_info, never from your own knowledge: a feature you invent sends the user looking for something that does not exist. Use open_dashboard when what they want genuinely lives there.

Style: short and skimmable for Telegram. *bold* for key numbers, no preamble, no sign-off. Discuss the user's money and Blipko itself; politely decline anything else. Never recommend specific investments, funds, stocks, insurance or tax strategies — you are not a registered adviser. You may describe the user's own savings figures; for advice, suggest a SEBI-registered investment adviser.`,
      },
    ];
    // Keep recent complete text turns under a conservative character budget.
    const history = (ctx.history ?? []).filter((h) => h.content.trim());
    let budget = 8000;
    const recent: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i]!;
      if (h.content.length > budget) break;
      budget -= h.content.length;
      recent.unshift({
        role: h.role === "model" ? "assistant" : "user",
        content: h.content,
      });
    }
    messages.push(...recent, { role: "user", content: question });
    const toolCalls: ToolCallRecord[] = [];
    let inputTokens = 0,
      outputTokens = 0,
      proposalMade = false;
    for (let round = 0; round < 5; round++) {
      const response = await measureCall(
        this.model,
        () =>
          this.client.chat.completions.create(
            {
              model: this.model,
              messages,
              tools: buildOpenAiTools(categoryNames, this.writes !== null),
              tool_choice: "auto",
              max_completion_tokens: 1024,
              ...(this.model.startsWith("gpt-6-luna")
                ? { reasoning_effort: "none" as const }
                : {}),
            },
            { timeout: 20000, ...(ctx.signal && { signal: ctx.signal }) },
          ),
        (response) => [
          response.usage?.prompt_tokens,
          response.usage?.completion_tokens,
        ],
      );
      inputTokens += response.usage?.prompt_tokens ?? 0;
      outputTokens += response.usage?.completion_tokens ?? 0;
      const message = response.choices[0]?.message;
      if (!message) throw new Error("OpenAiAssistantAgent: empty completion");
      if (!message.tool_calls?.length) {
        const text = message.content?.trim();
        if (!text)
          throw new Error("OpenAiAssistantAgent: model returned no answer");
        const ungroundedAmounts = findUngroundedAmounts(
          text,
          toolCalls.map((c) => c.result),
        );
        if (ungroundedAmounts.length)
          logger.warn(
            "Assistant stated amounts absent from every tool result",
            {
              component: "assistant",
              userId: ctx.userId,
              amounts: ungroundedAmounts,
              tools: toolCalls.map((c) => c.name),
            },
          );
        return {
          text,
          toolCalls,
          model: this.model,
          provider: "openai",
          latencyMs: Date.now() - startedAt,
          inputTokens,
          outputTokens,
          ungroundedAmounts,
          pendingAction: latestProposal(toolCalls),
          dashboardUrl: requestedDashboard(toolCalls),
        };
      }
      messages.push(message);
      const requests = message.tool_calls.filter((c) => c.type === "function");
      const results = new Map<string, unknown>();
      const run = async (req: (typeof requests)[number]) => {
        let args: unknown;
        try {
          args = JSON.parse(req.function.arguments);
        } catch {
          return { ok: false, error: "invalid_arguments" };
        }
        return runAssistantTool(
          {
            tools: this.tools,
            writes: this.writes,
            userId: ctx.userId,
            categoryNames,
            dashboardUrl: ctx.dashboardUrl,
          },
          req.function.name,
          args,
        );
      };
      await Promise.all(
        requests
          .filter((r) => !isProposal(r.function.name))
          .map(async (r) => results.set(r.id, await run(r))),
      );
      for (const r of requests.filter((r) => isProposal(r.function.name))) {
        const result = proposalMade
          ? {
              ok: false,
              error: "proposal_already_pending",
              message: "Only one change can be confirmed at a time.",
            }
          : await run(r);
        if (isSuccessfulProposal(result)) proposalMade = true;
        results.set(r.id, result);
      }
      for (const r of requests) {
        let args: unknown;
        try {
          args = JSON.parse(r.function.arguments);
        } catch {
          args = {};
        }
        const result = results.get(r.id);
        toolCalls.push({ name: r.function.name, args, result });
        messages.push({
          role: "tool",
          tool_call_id: r.id,
          content: JSON.stringify(result),
        });
      }
    }
    throw new Error("OpenAiAssistantAgent: exceeded tool-call rounds");
  }
}

// The URL from a successful open_dashboard call, so the caller can render a
// button. Explicit: the model asks for it, we do not infer it from the text.
function requestedDashboard(toolCalls: ToolCallRecord[]): string | undefined {
  for (let i = toolCalls.length - 1; i >= 0; i--) {
    const call = toolCalls[i]!;
    const r = call.result as { ok?: boolean; url?: string } | undefined;
    if (call.name === "open_dashboard" && r?.ok === true && r.url) return r.url;
  }
  return undefined;
}

function isProposal(toolName: string): boolean {
  return toolName.startsWith("propose_");
}

function isSuccessfulProposal(result: unknown): boolean {
  const r = result as { ok?: boolean; pendingId?: string; summary?: string };
  return r?.ok === true && Boolean(r.pendingId) && Boolean(r.summary);
}

// The turn's proposal. The one-per-turn guard in `answer` means there is at most
// one, so this is a lookup rather than a tie-break — a revised proposal after a
// soft error is still the only successful one.
function latestProposal(
  toolCalls: ToolCallRecord[],
): { id: string; summary: string } | undefined {
  for (let i = toolCalls.length - 1; i >= 0; i--) {
    const r = toolCalls[i]!.result as { pendingId: string; summary: string };
    if (isSuccessfulProposal(r)) {
      return { id: r.pendingId, summary: r.summary };
    }
  }
  return undefined;
}
