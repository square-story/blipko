"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

type UsageRow = {
  dailyLimit: number;
  used: number;
  inputTokens: number;
  outputTokens: number;
  timezone: string;
  locale: string;
  now: Date;
};

export async function getAiUsage() {
  const session = await auth();
  if (!session?.user?.id) return null;

  try {
    // Count in Postgres so Telegram update IDs never leave the database.
    // Match the bot's UTC window even before the first message of a new day.
    const [row] = await prisma.$queryRaw<UsageRow[]>`
      SELECT CASE WHEN COALESCE(settings."dailyLimit", policy."dailyLimit") = 0 THEN 0
                  ELSE COALESCE(CASE WHEN control."limitUntil" > CURRENT_TIMESTAMP THEN control."dailyLimit" END,
                                settings."dailyLimit", policy."dailyLimit") END AS "dailyLimit", account.timezone, account.locale,
             CURRENT_TIMESTAMP AS now,
             COALESCE(cardinality(usage."updateKeys"), 0) AS used,
             COALESCE(usage."inputTokens", 0) AS "inputTokens",
             COALESCE(usage."outputTokens", 0) AS "outputTokens"
      FROM "User" AS account
      JOIN "AiUsagePolicy" AS policy ON policy.id = 1
      LEFT JOIN "AdminSettings" AS settings ON settings.id = 1
      LEFT JOIN "AccountControl" AS control ON control."userId" = account.id
      LEFT JOIN "AiDailyUsage" AS usage ON usage."userId" = account.id
        AND usage.day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
      WHERE account.id = ${session.user.id}`;
    if (!row) return null;

    const reset = new Date(row.now);
    reset.setUTCHours(24, 0, 0, 0);
    const resetLabel = new Intl.DateTimeFormat(row.locale, {
      timeZone: row.timezone,
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(reset);
    return {
      limit: row.dailyLimit,
      used: row.used,
      remaining: Math.max(0, row.dailyLimit - row.used),
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      resetAt: reset.toISOString(),
      resetLabel,
      locale: row.locale,
    };
  } catch (error) {
    console.error("Could not read AI usage", error);
    return null;
  }
}
