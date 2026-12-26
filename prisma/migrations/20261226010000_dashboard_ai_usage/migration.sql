ALTER TABLE "AiDailyUsage"
  ADD COLUMN "inputTokens" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "outputTokens" INTEGER NOT NULL DEFAULT 0;

-- The web dashboard and the Telegram bot may run in separate services.
CREATE TABLE "AiUsagePolicy" (
  "id" INTEGER PRIMARY KEY CHECK ("id" = 1),
  "dailyLimit" INTEGER NOT NULL CHECK ("dailyLimit" >= 0)
);
