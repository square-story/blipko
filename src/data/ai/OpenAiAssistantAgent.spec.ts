import { describe, it, expect, vi } from "vitest";
const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create } };
  },
}));
vi.mock("../../config/env", () => ({
  env: { OPENAI_API_KEY: "test", OPENAI_PARSER_MODEL: "gpt-6-luna" },
}));
import { OpenAiAssistantAgent } from "./OpenAiAssistantAgent";
const ctx = {
  userId: "u1",
  currency: "INR",
  payday: 1,
  monthlyIncome: "₹50,000",
  today: "2026-12-23",
  dashboardUrl: "https://example.com",
  period: {
    start: "2026-12-01",
    end: "2026-12-31",
    day: 23,
    daysInPeriod: 31,
    remainingDays: 8,
  },
};
describe("OpenAiAssistantAgent", () => {
  it("uses tool results and records usage", async () => {
    create.mockReset();
    create
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "c1",
                  type: "function",
                  function: {
                    name: "get_spend_by_category",
                    arguments: '{"category":"Food"}',
                  },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 10 },
      })
      .mockResolvedValueOnce({
        choices: [{ message: { role: "assistant", content: "Food: ₹1,200" } }],
        usage: { prompt_tokens: 120, completion_tokens: 20 },
      });
    const tools = {
      getCategories: vi
        .fn()
        .mockResolvedValue({ categories: [{ name: "Food" }] }),
      getSpendByCategory: vi
        .fn()
        .mockResolvedValue({
          range: { from: "2026-12-01", to: "2026-12-23" },
          categories: [{ name: "Food", total: "₹1,200" }],
        }),
    };
    const result = await new OpenAiAssistantAgent(
      tools as any,
      null,
      "test",
      "gpt-6-luna",
    ).answer("Food?", ctx);
    expect(result.inputTokens).toBe(220);
    expect(result.outputTokens).toBe(30);
    expect(result.ungroundedAmounts).toEqual([]);
    expect(tools.getSpendByCategory).toHaveBeenCalled();
    expect(create.mock.calls[0]![0].reasoning_effort).toBe("none");
  });
  it("allows only one successful proposal per turn", async () => {
    create.mockReset();
    const call = (id: string) => ({
      id,
      type: "function",
      function: {
        name: "propose_delete_expense",
        arguments: JSON.stringify({ expenseId: id }),
      },
    });
    create
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [call("a"), call("b")],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [
          { message: { role: "assistant", content: "Please confirm." } },
        ],
      });
    const writes = {
      proposeDeleteExpense: vi
        .fn()
        .mockResolvedValue({
          ok: true,
          pendingId: "p1",
          summary: "Delete expense",
        }),
    };
    const tools = {
      getCategories: vi.fn().mockResolvedValue({ categories: [] }),
    };
    const result = await new OpenAiAssistantAgent(
      tools as any,
      writes as any,
      "test",
      "gpt-6-luna",
    ).answer("delete expenses", ctx);
    expect(writes.proposeDeleteExpense).toHaveBeenCalledTimes(1);
    expect(result.pendingAction).toEqual({
      id: "p1",
      summary: "Delete expense",
    });
    expect(result.toolCalls[1]?.result).toMatchObject({
      error: "proposal_already_pending",
    });
  });
});
