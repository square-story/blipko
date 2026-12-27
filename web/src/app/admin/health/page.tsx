import Link from "next/link";
import { requireOwner } from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { health } from "../data";
import { Heading, Stats, Panel, GridTable, dateTime } from "../shared";
import { prisma } from "@/lib/prisma";

async function backend() {
  const origin = process.env.ADMIN_BACKEND_URL;
  if (!origin) return "Not set";
  try {
    const res = await fetch(new URL("/health", origin), {
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
      redirect: "error",
    });
    return res.ok && (await res.json()).success === true
      ? "Online"
      : "Check API";
  } catch {
    return "Unreachable";
  }
}
const jobs = {
  pruned: "History cleanup",
  recurring: "Recurring entries",
  nudges: "Budget reminders",
  report: "Cycle reports",
  boxes: "Savings alerts",
};
export default async function Health() {
  await requireOwner();
  const [state, api, errors] = await Promise.all([
    health(),
    backend(),
    prisma.jobRun.findMany({
      where: { failures: { gt: 0 } },
      orderBy: { startedAt: "desc" },
      take: 8,
    }),
  ]);
  return (
    <>
      <Heading
        title="System health"
        description="Live web and database connection · UTC"
      >
        <Button variant="outline" asChild>
          <a
            href="https://github.com/square-story/blipko/actions/workflows/cron.yml"
            target="_blank"
            rel="noreferrer"
          >
            Open scheduled workflow ↗
          </a>
        </Button>
      </Heading>
      <Stats
        items={[
          [
            "Backend API",
            api,
            api === "Not set" ? "Set ADMIN_BACKEND_URL" : "Health endpoint",
          ],
          ["Pending replies", state.pending, "Older than 15 minutes"],
          [
            "Provider failures",
            state.failures,
            <Link key="usage" className="underline" href="/admin/usage?days=1">
              Last hour · View usage
            </Link>,
          ],
          ["Database", "Online", "Admin queries succeeded"],
        ]}
      />
      <Panel
        title="Scheduled jobs"
        description="Latest run of each job. The scheduled workflow normally starts every 20 minutes."
      >
        {state.issues.map((issue) => (
          <p className="mb-2 text-sm text-destructive" key={issue}>
            {issue}
          </p>
        ))}
        <GridTable
          headers={[
            "Job",
            "Status",
            "Last run",
            "Duration",
            "Processed",
            "Failures",
          ]}
          rows={Object.entries(jobs).map(([id, name]) => {
            const run = state.jobs.find((j) => j.job === id);
            const paused =
              state.settings?.reminders === false &&
              !["recurring", "pruned"].includes(id);
            const status = paused
              ? "Paused"
              : !run
                ? "Waiting"
                : run.failures
                  ? "Failed"
                  : +run.startedAt < new Date().getTime() - 5400000
                    ? "Overdue"
                    : "OK";
            return [
              name,
              <Badge
                key={id}
                variant={
                  ["Failed", "Overdue"].includes(status)
                    ? "destructive"
                    : "secondary"
                }
              >
                {status}
              </Badge>,
              dateTime(run?.startedAt),
              run ? run.durationMs + " ms" : "—",
              run?.processed ?? "—",
              run?.failures ?? "—",
            ];
          })}
        />
      </Panel>
      <div className="grid gap-5 md:grid-cols-2">
        <Panel title="Recent job failures">
          <GridTable
            headers={["When", "Job", "Failures"]}
            rows={errors.map((row) => [
              dateTime(row.startedAt),
              row.job,
              row.failures,
            ])}
            empty="No recorded failures"
          />
        </Panel>
        <Panel
          title="Telegram alerts"
          description="Last notification per issue. Set ADMIN_TELEGRAM_CHAT_ID on the bot to receive alerts."
        >
          <GridTable
            headers={["Last sent", "Issue"]}
            rows={state.alerts.map((row) => [dateTime(row.sentAt), row.key])}
            empty="No notifications recorded"
          />
        </Panel>
      </div>
    </>
  );
}
