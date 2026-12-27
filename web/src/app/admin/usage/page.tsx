import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireOwner } from "@/lib/admin";
import { dailySeries } from "../data";
import {
  Heading,
  Stats,
  Panel,
  GridTable,
  type Query,
  period,
  usd,
} from "../shared";
import { Trend } from "../trends";

export default async function Usage({ searchParams }: { searchParams: Query }) {
  await requireOwner();
  const { days, start } = period((await searchParams).days);
  const [daily, providers, heavy, quality] = await Promise.all([
    dailySeries(start),
    prisma.providerCall.groupBy({
      by: ["model", "failed"],
      where: { createdAt: { gte: start } },
      _count: true,
      _avg: { durationMs: true },
      _sum: {
        inputTokens: true,
        outputTokens: true,
        voiceSeconds: true,
        estimatedUsd: true,
      },
    }),
    prisma.$queryRaw<
      { id: string; name: string | null; calls: number; cost: number | null }[]
    >`
      SELECT u.id, u.name, count(*)::int calls, sum(c."estimatedUsd") cost
      FROM "ProviderCall" c JOIN "User" u ON u.id=c."userId"
      WHERE c."createdAt">=${start} GROUP BY u.id ORDER BY cost DESC NULLS LAST,calls DESC LIMIT 10`,
    prisma.$queryRaw<{ low: number; total: number }[]>`
      SELECT count(*) FILTER (WHERE confidence < 0.7)::int low, count(confidence)::int total
      FROM "ParseLog" WHERE "createdAt" >= (${start} AT TIME ZONE 'UTC')`,
  ]);
  const totals = daily.reduce(
    (a, p) => ({
      credits: a.credits + p.credits,
      cost: a.cost + (p.cost ?? 0),
      unpriced: a.unpriced + p.unpriced,
      calls: a.calls + p.calls,
      blocked: a.blocked + p.blocked,
    }),
    { credits: 0, cost: 0, unpriced: 0, calls: 0, blocked: 0 },
  );
  const tokens = providers.reduce(
    (n, p) => n + (p._sum.inputTokens ?? 0) + (p._sum.outputTokens ?? 0),
    0,
  );
  const seconds = providers.reduce((n, p) => n + (p._sum.voiceSeconds ?? 0), 0);
  return (
    <>
      <Heading
        title="AI & usage"
        description="Credits count messages. Calls include retries, tools and fallbacks. All dates in UTC."
        days={days}
      />
      <Stats
        items={[
          [
            "Credits used",
            totals.credits,
            `${totals.blocked} requests limited`,
          ],
          [
            "Estimated cost",
            totals.calls > totals.unpriced ? usd(totals.cost) : "—",
            `${totals.unpriced} unpriced calls excluded`,
          ],
          ["Tokens", tokens.toLocaleString(), `${totals.calls} provider calls`],
          [
            "Voice minutes",
            (seconds / 60).toFixed(1),
            "Recorded audio duration",
          ],
        ]}
      />
      <div className="grid gap-5 md:grid-cols-2">
        <Trend title="Daily AI credits" rows={daily} metric="credits" />
        <Trend title="Estimated daily cost" rows={daily} metric="cost" />
      </div>
      <Panel
        title="Provider activity"
        description="Estimates use the configured USD rates at call time. Missing rates and unknown usage are excluded."
      >
        <GridTable
          headers={[
            "Model",
            "Result",
            "Calls",
            "Avg. time",
            "Input",
            "Output",
            "Voice",
            "Estimated",
          ]}
          rows={providers.map((p) => [
            p.model,
            p.failed ? "Failed" : "Completed",
            p._count,
            Math.round(p._avg.durationMs ?? 0) + " ms",
            p._sum.inputTokens,
            p._sum.outputTokens,
            p._sum.voiceSeconds == null ? "—" : p._sum.voiceSeconds + " s",
            usd(p._sum.estimatedUsd),
          ])}
        />
      </Panel>
      <Panel
        title="Highest usage by cost"
        description={`${quality[0].low} of ${quality[0].total} scored parses had confidence below 70% across all users.`}
      >
        <GridTable
          headers={["User", "Calls", "Estimated"]}
          rows={heavy.map((u) => [
            <Link
              key={u.id}
              className="underline"
              href={`/admin/users/${u.id}`}
            >
              {u.name || u.id}
            </Link>,
            u.calls,
            usd(u.cost),
          ])}
        />
      </Panel>
    </>
  );
}
