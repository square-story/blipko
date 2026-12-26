import type { PrismaClient } from "@prisma/client";

// Keep the user-facing allowance in sync without giving the dashboard
// access to the bot configuration or requiring a second environment variable.
export async function publishAiLimit(db: PrismaClient, dailyLimit: number) {
  await db.aiUsagePolicy.upsert({
    where: { id: 1 },
    update: { dailyLimit },
    create: { id: 1, dailyLimit },
  });
}

// PostgreSQL serializes conflicting updates to this account. A retry of
// the same Telegram update uses the same slot, even at the limit.
export async function reserveAiMessage(
  db: PrismaClient,
  userId: string,
  key: string,
  limit: number,
): Promise<number | null> {
  if (limit <= 0) return null;
  const [result] = await db.$queryRaw<{ used: number }[]>`
    INSERT INTO "AiDailyUsage" AS usage ("userId", "day", "updateKeys")
    VALUES (${userId}, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date, ARRAY[${key}]::text[])
    ON CONFLICT ("userId") DO UPDATE SET
      "day" = excluded."day",
      "inputTokens" = CASE WHEN usage."day" < excluded."day" THEN 0 ELSE usage."inputTokens" END,
      "outputTokens" = CASE WHEN usage."day" < excluded."day" THEN 0 ELSE usage."outputTokens" END,
      "updateKeys" = CASE
        WHEN usage."day" < excluded."day" THEN excluded."updateKeys"
        WHEN ${key} = ANY(usage."updateKeys") THEN usage."updateKeys"
        ELSE usage."updateKeys" || excluded."updateKeys"
      END
    WHERE usage."day" < excluded."day" OR (usage."day" = excluded."day" AND (
      ${key} = ANY(usage."updateKeys") OR cardinality(usage."updateKeys") < ${limit}
    ))
    RETURNING cardinality("updateKeys") AS used`;
  return result?.used ?? null;
}
