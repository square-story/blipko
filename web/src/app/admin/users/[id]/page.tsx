import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import {
  Audit,
  Heading,
  Stats,
  Panel,
  GridTable,
  dateTime,
  period,
  today,
  usd,
} from "../../shared";
import { Control } from "../../controls";

export default async function UserDetails({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireOwner();
  const { id } = await params;
  const account = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      isEarlyAdopter: true,
      hasOnboarded: true,
      control: true,
      activity: { orderBy: { day: "desc" }, take: 1 },
      _count: {
        select: {
          expenses: { where: { isDeleted: false } },
          incomes: { where: { isDeleted: false } },
        },
      },
    },
  });
  if (!account) notFound();
  const where = { userId: id, createdAt: { gte: period(30).start } };
  const [calls, usage, errors, audit, settings, policy, linked] =
    await Promise.all([
      prisma.providerCall.aggregate({
        where,
        _count: true,
        _sum: {
          estimatedUsd: true,
          voiceSeconds: true,
          inputTokens: true,
          outputTokens: true,
        },
      }),
      prisma.dailyActivity.aggregate({
        where: { userId: id, day: { gte: period(30).start } },
        _sum: { credits: true, blocked: true, telegram: true },
      }),
      prisma.providerCall.findMany({
        where: { ...where, failed: true },
        select: { model: true, createdAt: true, durationMs: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.adminAudit.findMany({
        where: { targetId: id },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.adminSettings.findUnique({ where: { id: 1 } }),
      prisma.aiUsagePolicy.findUnique({ where: { id: 1 } }),
      prisma.user.count({ where: { id, telegramId: { not: null } } }),
    ]);
  const last = account.activity[0];
  const active =
    account.control?.limitUntil && account.control.limitUntil > new Date();
  const base = settings?.dailyLimit ?? policy?.dailyLimit;
  const limit = base === 0 ? 0 : active ? account.control?.dailyLimit : base;
  const suspended = account.control?.suspended;
  return (
    <>
      <Heading
        title={account.name || "Account"}
        description={account.email || id}
      >
        <Button asChild variant="outline">
          <Link href="/admin/users">All users</Link>
        </Button>
      </Heading>
      <Stats
        items={[
          [
            "Account",
            suspended
              ? "Suspended"
              : account.hasOnboarded
                ? "Active"
                : "Onboarding",
            "Joined " + dateTime(account.createdAt),
          ],
          [
            "Telegram",
            linked ? "Linked" : "Unlinked",
            `${usage._sum.telegram ?? 0} interactions · 30d`,
          ],
          [
            "AI credits today",
            `${last && +last.day === +today() ? last.credits : 0} / ${limit ?? "—"}`,
            active
              ? "Override until " + dateTime(account.control?.limitUntil)
              : "Resets at 00:00 UTC",
          ],
          [
            "Estimated cost",
            usd(calls._sum.estimatedUsd),
            `${calls._count} provider calls · 30d`,
          ],
        ]}
      />
      <Panel title="Account details" description={id}>
        <GridTable
          headers={[
            "Last active (UTC)",
            "Early adopter",
            "Setup",
            "Entries",
            "Credits · 30d",
            "Limited · 30d",
            "Voice · 30d",
            "Tokens · 30d",
          ]}
          rows={[
            [
              dateTime(last?.lastSeen),
              account.isEarlyAdopter ? "Yes" : "No",
              account.hasOnboarded ? "Complete" : "Incomplete",
              account._count.expenses + account._count.incomes,
              usage._sum.credits ?? 0,
              usage._sum.blocked ?? 0,
              (calls._sum.voiceSeconds ?? 0) + " s",
              (calls._sum.inputTokens ?? 0) + (calls._sum.outputTokens ?? 0),
            ],
          ]}
        />
      </Panel>
      <Panel
        title="Support actions"
        description="Changes take effect on the next request and are recorded below."
      >
        <div className="flex flex-wrap gap-2">
          <Control
            title="Set temporary limit"
            action="allowance"
            targetId={id}
            description="Replace the daily allowance for 24 hours. Credits already used still count. A global pause takes priority."
          />
          {active && (
            <Control
              title="Restore default limit"
              action="reset"
              targetId={id}
              description="End this account’s temporary override now."
            />
          )}
          {actor !== id && linked > 0 && (
            <Control
              title="Disconnect Telegram"
              action="disconnect"
              targetId={id}
              description="Clear the link, pending replies and link token. The user can reconnect from Settings."
            />
          )}
          {actor !== id && (
            <Control
              title={suspended ? "Reactivate account" : "Suspend account"}
              action={suspended ? "reactivate" : "suspend"}
              targetId={id}
              description={
                suspended
                  ? "Allow sign-in, Telegram and scheduled jobs again."
                  : "End all sessions, discard pending replies and block sign-in, Telegram and scheduled jobs."
              }
            />
          )}
        </div>
      </Panel>
      <Panel title="Recent provider failures" description="Last 30 days · UTC">
        <GridTable
          headers={["Time", "Model", "Duration"]}
          rows={errors.map((e) => [
            dateTime(e.createdAt),
            e.model,
            e.durationMs + " ms",
          ])}
          empty="No failures recorded"
        />
      </Panel>
      <Audit rows={audit} />
    </>
  );
}
