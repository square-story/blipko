import { Prisma, type PrismaClient } from "@prisma/client";
import { env } from "../../config/env";
import { TelegramMessageService } from "../../data/messaging/TelegramMessageService";
import { logger } from "../../utils/logger";

// No customer identifiers or error bodies ever leave the server.
export async function notifyAdmin(
  db: PrismaClient,
  key: string,
  message: string,
  lastRun?: Date,
) {
  const to = env.ADMIN_TELEGRAM_CHAT_ID;
  if (!to) return;
  try {
    // A scheduler incident ends only when a later cleanup runs. Other
    // notifications keep their hourly cooldown.
    const cutoff = lastRun ?? Prisma.sql`CURRENT_TIMESTAMP - interval '1 hour'`;
    const claimed = await db.$executeRaw`
      INSERT INTO "AdminAlert" (key) VALUES (${key})
      ON CONFLICT (key) DO UPDATE SET "sentAt" = CURRENT_TIMESTAMP
      WHERE "AdminAlert"."sentAt" < ${cutoff}`;
    if (!claimed) return;
    try {
      await new TelegramMessageService().sendMessage({
        to,
        body: `Blipko admin · ${message}\n${env.WEB_APP_URL}/admin/health`,
      });
    } catch {
      await db.adminAlert.deleteMany({ where: { key } });
      logger.warn("Admin Telegram alert delivery failed", { key });
    }
  } catch {
    logger.warn("Could not process admin alert", { key });
  }
}

export async function checkAlerts(
  db: PrismaClient,
  now: Date,
  budget: number | null,
) {
  if (!env.ADMIN_TELEGRAM_CHAT_ID) return;
  const [pending, failures, cost] = await Promise.all([
    db.processedMessage.count({
      where: {
        replies: { not: Prisma.DbNull },
        processedAt: { lt: new Date(+now - 15 * 60_000) },
      },
    }),
    db.providerCall.count({
      where: { failed: true, createdAt: { gte: new Date(+now - 60 * 60_000) } },
    }),
    budget &&
      db.providerCall.aggregate({
        where: { createdAt: { gte: new Date(now.toISOString().slice(0, 10)) } },
        _sum: { estimatedUsd: true },
      }),
  ]);
  if (pending)
    await notifyAdmin(
      db,
      "pending",
      `${pending} Telegram replies pending for over 15 minutes.`,
    );
  if (failures >= 3)
    await notifyAdmin(
      db,
      "provider",
      `${failures} provider calls failed in the past hour.`,
    );
  if (budget && cost && (cost._sum.estimatedUsd ?? 0) >= budget)
    await notifyAdmin(
      db,
      "budget",
      "Estimated daily AI spending reached the configured budget.",
    );
}

// This check runs independently of the scheduled jobs it monitors.
export async function checkScheduler(db: PrismaClient, started: number) {
  if (!env.ADMIN_TELEGRAM_CHAT_ID) return;
  try {
    const latest = await db.jobRun.findFirst({
      where: { job: "pruned" },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true },
    });
    if (Date.now() - (latest?.startedAt.getTime() ?? started) > 90 * 60_000)
      await notifyAdmin(
        db,
        "scheduler",
        "No scheduled cleanup run in 90 minutes.",
        latest?.startedAt ?? new Date(0),
      );
  } catch {
    logger.warn("Could not check scheduler status");
  }
}
