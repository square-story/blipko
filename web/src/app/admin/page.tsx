import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { requireOwner } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { dailySeries, health } from "./data";
import {
  Heading,
  Stats,
  period,
  type Query,
  today,
  usd,
  Panel,
} from "./shared";
import { Trend } from "./trends";

export default async function Overview({
  searchParams,
}: {
  searchParams: Query;
}) {
  await requireOwner();
  const { start, days } = period((await searchParams).days);
  const [
    total,
    onboarded,
    linked,
    daily,
    ops,
    active,
    expenses,
    incomes,
    blocked,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { hasOnboarded: true } }),
    prisma.user.count({ where: { telegramId: { not: null } } }),
    dailySeries(start),
    health(),
    prisma.$queryRaw<
      { count: number }[]
    >`SELECT count(DISTINCT "userId")::int AS count FROM "DailyActivity" WHERE day>=(${start} AT TIME ZONE 'UTC')`,
    prisma.expense.count({
      where: { isDeleted: false, date: { gte: start, lte: new Date() } },
    }),
    prisma.income.count({
      where: { isDeleted: false, date: { gte: start, lte: new Date() } },
    }),
    prisma.dailyActivity.count({ where: { day: today(), blocked: { gt: 0 } } }),
  ]);
  const latest = daily[daily.length - 1];
  const sum = (key: "accounts" | "credits" | "cost" | "unpriced") =>
    daily.reduce((n, p) => n + (p[key] ?? 0), 0);
  const cost = daily.some((p) => p.cost != null) ? usd(sum("cost")) : "—";
  return (
    <>
      <Heading
        title="Overview"
        description="Product activity and service status · UTC"
        days={days}
      />
      <Stats
        items={[
          ["Total users", total, `+${sum("accounts")} in this period`],
          ["Active users", active[0].count, `${latest.active} active today`],
          ["AI credits used", sum("credits"), `${latest.credits} today`],
          [
            "Estimated AI cost",
            cost,
            `${sum("unpriced")} calls without pricing`,
          ],
        ]}
      />
      <Alert variant={ops.issues.length ? "destructive" : "default"}>
        {ops.issues.length ? <TriangleAlert /> : <CircleCheck />}
        <AlertTitle>
          {ops.issues.length
            ? "Needs attention"
            : "No current job or delivery alerts"}
        </AlertTitle>
        <AlertDescription>
          {ops.issues.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
          <Link href="/admin/health" className="underline">
            View system health
          </Link>
        </AlertDescription>
      </Alert>
      <div className="grid gap-5 md:grid-cols-2">
        <Trend title="New accounts" rows={daily} metric="accounts" />
        <Trend title="Daily active users" rows={daily} metric="active" />
      </div>
      <Panel
        title="Product adoption"
        description="Account milestones cover all users. Active users opened the dashboard or interacted with the bot."
      >
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ["Onboarded", onboarded],
            ["Telegram linked", linked],
            ["Transactions dated in period", expenses + incomes],
            [
              "Limited today",
              <Link
                key="limited"
                className="underline"
                href="/admin/users?filter=limited"
              >
                {blocked}
              </Link>,
            ],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}
