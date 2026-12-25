import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";

export const aiScope = new AsyncLocalStorage<{ userId?: string }>();

export function recordTokenUsage(
  model: string,
  inputTokens: number | undefined,
  outputTokens: number | undefined,
) {
  const rate = env.AI_TOKEN_RATES_USD?.[model];
  const estimatedUsd =
    rate && inputTokens != null && outputTokens != null
      ? (inputTokens * rate.input + outputTokens * rate.output) / 1_000_000
      : null;
  logger.info("ai.usage", {
    userId: aiScope.getStore()?.userId,
    model,
    inputTokens,
    outputTokens,
    estimatedUsd,
  });
}

export function recordVoiceUsage(userId: string, seconds?: number) {
  const rate = env.AI_VOICE_USD_PER_MINUTE;
  const estimatedUsd =
    rate != null && seconds != null ? (seconds * rate) / 60 : null;
  logger.info("ai.usage", { userId, model: "sarvam", seconds, estimatedUsd });
}
