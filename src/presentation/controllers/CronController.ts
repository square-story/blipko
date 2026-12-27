import { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "crypto";
import { PrismaClient } from "@prisma/client";
import { SendBudgetNudgesUseCase } from "../../application/use-cases/SendBudgetNudges";
import { PostRecurringChargesUseCase } from "../../application/use-cases/PostRecurringCharges";
import { SendCycleReportUseCase } from "../../application/use-cases/SendCycleReport";
import { SendBoxTargetAlertsUseCase } from "../../application/use-cases/SendBoxTargetAlerts";
import { chatCutoff } from "../../utils/chatRetention";
import { notifyAdmin, checkAlerts } from "./adminAlerts";
import { logger } from "../../utils/logger";

const log = logger.child({ component: "cron" });

// Runs the scheduled jobs, driven by the GitHub Actions cron
// (.github/workflows/cron.yml) hitting POST /api/cron/tick with the shared
// secret every 20 minutes. Each job self-gates on a multi-hour window in the
// user's local timezone and dedupes itself, so the same tick delivers everything
// at the right local time and repeat ticks inside a window are no-ops.
// `?force=1` bypasses the window gate (testing); `?only=nudges|recurring|report`
// runs a single job.
export class CronController {
  constructor(
    private readonly sendBudgetNudges: SendBudgetNudgesUseCase,
    private readonly postRecurringCharges: PostRecurringChargesUseCase,
    private readonly sendCycleReport: SendCycleReportUseCase,
    private readonly sendBoxTargetAlerts: SendBoxTargetAlertsUseCase,
    private readonly prisma: PrismaClient,
    private readonly cronSecret: string,
  ) {}

  private authorized(req: Request): boolean {
    const incoming = req.headers["x-cron-secret"];
    if (typeof incoming !== "string") return false;
    const a = Buffer.from(incoming);
    const b = Buffer.from(this.cronSecret);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async handleTick(req: Request, res: Response, next: NextFunction) {
    try {
      if (!this.authorized(req)) {
        res.status(403).json({ success: false, message: "Forbidden" });
        return;
      }

      const now = new Date();
      const force = req.query.force === "1" || req.query.force === "true";
      const only =
        typeof req.query.only === "string" ? req.query.only : undefined;
      const wants = (name: string) => !only || only === name;

      // Expire history on every tick, even if a later scheduled job fails.
      const data: Record<string, unknown> = {};
      const settings = await this.prisma.adminSettings.findUnique({
        where: { id: 1 },
      });
      let failed = false;
      const run = async (
        job: string,
        execute: () => Promise<{
          sent?: number;
          posted?: number;
          failures?: number;
          conversations?: number;
          processed?: number;
        }>,
      ) => {
        const start = Date.now();
        let processed = 0,
          failures = 0;
        try {
          const result = await execute();
          data[job] = result;
          processed =
            result.sent ??
            result.posted ??
            (result.conversations ?? 0) + (result.processed ?? 0);
          failures = result.failures ?? 0;
        } catch (err) {
          failed = true;
          failures = 1;
          log.error("Scheduled job failed", { job, err });
        }
        await this.prisma.jobRun
          .create({
            data: {
              job,
              startedAt: new Date(start),
              durationMs: Date.now() - start,
              processed,
              failures,
            },
          })
          .catch((err) =>
            log.error("Could not persist job status", { job, err }),
          );
        if (failures)
          await notifyAdmin(
            this.prisma,
            job,
            `${job} had ${failures} failure(s).`,
          );
      };
      await run("pruned", () => this.prune());
      if (wants("recurring"))
        await run("recurring", () =>
          this.postRecurringCharges.execute(now, force),
        );
      if (settings?.reminders !== false) {
        if (wants("nudges"))
          await run("nudges", () => this.sendBudgetNudges.execute(now, force));
        if (wants("report"))
          await run("report", () => this.sendCycleReport.execute(now, force));
        if (wants("boxes"))
          await run("boxes", () => this.sendBoxTargetAlerts.execute());
      }
      await checkAlerts(this.prisma, now, settings?.budgetUsd ?? null).catch(
        (err) => log.error("Admin monitoring failed", { err }),
      );
      if (failed) {
        res.status(500).json({ success: false, data });
        return;
      }
      log.info("Cron tick complete", { force, only: only ?? "all", ...data });
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  private async prune(): Promise<{ conversations: number; processed: number }> {
    const cutoff = chatCutoff();
    const conv = await this.prisma.conversationMessage.deleteMany({
      where: { createdAt: { lte: cutoff } },
    });
    const proc = await this.prisma.processedMessage.deleteMany({
      where: { processedAt: { lt: cutoff } },
    });
    const expired = new Date(Date.now() - 100 * 86400000);
    await this.prisma.jobRun.deleteMany({
      where: { startedAt: { lt: expired } },
    });
    await this.prisma.providerCall.deleteMany({
      where: { createdAt: { lt: expired } },
    });
    return { conversations: conv.count, processed: proc.count };
  }
}
