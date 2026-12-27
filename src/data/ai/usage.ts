import { AsyncLocalStorage } from "node:async_hooks";
import type { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";

type Call = Omit<Prisma.ProviderCallCreateManyInput, "userId">;
export const aiScope = new AsyncLocalStorage<{
  userId?: string;
  inputTokens: number;
  outputTokens: number;
  calls: Call[];
}>();

function record(call: Call) {
  const scope = aiScope.getStore();
  if (scope) {
    scope.inputTokens += call.inputTokens ?? 0;
    scope.outputTokens += call.outputTokens ?? 0;
    scope.calls.push(call);
  }
  logger.info("ai.usage", { userId: scope?.userId, ...call });
}

export function recordTokenUsage(
  model: string,
  inputTokens: number | undefined,
  outputTokens: number | undefined,
  durationMs = 0,
) {
  const rate = env.AI_TOKEN_RATES_USD?.[model];
  const estimatedUsd =
    rate && inputTokens != null && outputTokens != null
      ? (inputTokens * rate.input + outputTokens * rate.output) / 1_000_000
      : null;
  record({
    model,
    inputTokens: inputTokens ?? 0,
    outputTokens: outputTokens ?? 0,
    durationMs,
    estimatedUsd,
    failed: false,
  });
}

export async function measureCall<T>(
  model: string,
  request: () => Promise<T>,
  usage:
    | ((response: T) => [number | undefined, number | undefined])
    | { seconds: number | undefined },
): Promise<T> {
  const start = Date.now();
  try {
    const result = await request();
    const durationMs = Date.now() - start;
    if (typeof usage === "function") {
      recordTokenUsage(model, ...usage(result), durationMs);
    } else {
      const rate = env.AI_VOICE_USD_PER_MINUTE;
      const voiceSeconds = usage.seconds;
      const estimatedUsd =
        rate != null && voiceSeconds != null
          ? (voiceSeconds * rate) / 60
          : null;
      record({
        model,
        durationMs,
        voiceSeconds: voiceSeconds ?? null,
        estimatedUsd,
        failed: false,
      });
    }
    return result;
  } catch (error) {
    record({ model, durationMs: Date.now() - start, failed: true });
    throw error;
  }
}
