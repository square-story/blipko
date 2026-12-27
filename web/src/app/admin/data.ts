import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireOwner } from "@/lib/admin";
import type { Point } from "./trends";
import { today } from "./shared";

export async function dailySeries(start: Date) {
  await requireOwner();
  return prisma.$queryRaw<Point[]>`
    WITH activity AS (
      SELECT day, count(*)::int active, sum(credits)::int credits, sum(telegram)::int telegram, sum(blocked)::int blocked
      FROM "DailyActivity" WHERE day >= (${start} AT TIME ZONE 'UTC') GROUP BY day
    ), costs AS (
      SELECT ("createdAt" AT TIME ZONE 'UTC')::date AS day, sum("estimatedUsd") cost, count(*)::int calls,
        count(*) FILTER (WHERE "estimatedUsd" IS NULL)::int unpriced
      FROM "ProviderCall" WHERE "createdAt" >= ${start} GROUP BY 1
    ), signups AS (
      SELECT "createdAt"::date AS day, count(*)::int accounts FROM "User" WHERE "createdAt" >= (${start} AT TIME ZONE 'UTC') GROUP BY 1
    )
    SELECT d.day, COALESCE(active,0) active, COALESCE(accounts,0) accounts, COALESCE(credits,0) credits,
      COALESCE(telegram,0) telegram, COALESCE(blocked,0) blocked, cost, COALESCE(calls,0) calls, COALESCE(unpriced,0) unpriced
    FROM generate_series((${start} AT TIME ZONE 'UTC'), (${today()} AT TIME ZONE 'UTC'), interval '1 day') AS d(day)
    LEFT JOIN activity USING(day) LEFT JOIN costs USING(day) LEFT JOIN signups USING(day) ORDER BY d.day`;
}

export async function health() {
  await requireOwner();
  const [settings, jobs, pending, failures, alerts, spend] = await Promise.all([
    prisma.adminSettings.findUnique({ where: { id: 1 } }),
    prisma.$queryRaw<
      import("@prisma/client").JobRun[]
    >`SELECT DISTINCT ON (job) * FROM "JobRun" ORDER BY job, "startedAt" DESC`,
    prisma.processedMessage.count({
      where: {
        replies: { not: Prisma.DbNull },
        processedAt: { lt: new Date(Date.now() - 900000) },
      },
    }),
    prisma.providerCall.count({
      where: {
        failed: true,
        createdAt: { gte: new Date(Date.now() - 3600000) },
      },
    }),
    prisma.adminAlert.findMany({ orderBy: { sentAt: "desc" }, take: 5 }),
    prisma.providerCall.aggregate({
      where: { createdAt: { gte: today() } },
      _sum: { estimatedUsd: true },
    }),
  ]);
  const issues: string[] = [];
  const tick = jobs.find((j) => j.job === "pruned");
  if (!tick) issues.push("Waiting for the first scheduled run");
  else if (+tick.startedAt < Date.now() - 5400000)
    issues.push("No cleanup run in 90 minutes");
  for (const job of jobs)
    if (job.failures)
      issues.push(`${job.job} · ${job.failures} failures in the latest run`);
  if (pending) issues.push(`${pending} replies pending for over 15 minutes`);
  if (failures)
    issues.push(`${failures} provider calls failed in the past hour`);
  if (
    settings?.budgetUsd &&
    (spend._sum.estimatedUsd ?? 0) >= settings.budgetUsd
  )
    issues.push("Daily AI spending threshold reached");
  return { settings, jobs, pending, failures, alerts, issues, tick };
}
