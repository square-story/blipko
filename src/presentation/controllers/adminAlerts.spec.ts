import { afterEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { Request, Response } from "express";

const mocks = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("../../config/env", () => ({
  env: {
    ADMIN_TELEGRAM_CHAT_ID: "1001",
    WEB_APP_URL: "https://example.invalid",
  },
}));
vi.mock("../../data/messaging/TelegramMessageService", () => ({
  TelegramMessageService: class {
    sendMessage = mocks.send;
  },
}));
import { checkAlerts, checkScheduler, notifyAdmin } from "./adminAlerts";
import { CronController } from "./CronController";

afterEach(() => vi.resetAllMocks());

describe("admin monitoring", () => {
  it("sends aggregate notifications for failed providers, spending and delayed replies", async () => {
    const db = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      processedMessage: { count: async () => 1 },
      providerCall: {
        count: async () => 3,
        aggregate: async () => ({ _sum: { estimatedUsd: 1.02 } }),
      },
      jobRun: { findFirst: async () => ({ startedAt: new Date(0) }) },
    } as unknown as PrismaClient;
    await checkAlerts(db, new Date(), 1);
    await checkScheduler(db, Date.now());
    expect(mocks.send).toHaveBeenCalledTimes(4);
    expect(mocks.send).toHaveBeenCalledWith({
      to: "1001",
      body: expect.stringContaining("90 minutes"),
    });
  });
  it("only rearms a stale scheduler warning after another cleanup run", async () => {
    const now = Date.now();
    let latest: Date | undefined;
    let sentAt = 0;
    const db = {
      jobRun: { findFirst: async () => latest && { startedAt: latest } },
      $executeRaw: vi.fn(async (_sql, key, cutoff: Date) => {
        expect(key).toBe("scheduler");
        if (sentAt && sentAt >= +cutoff) return 0;
        sentAt = Date.now();
        return 1;
      }),
    } as unknown as PrismaClient;
    const check = () => checkScheduler(db, now);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(now);
      await check();
      expect(mocks.send).not.toHaveBeenCalled();
      vi.setSystemTime(now + 91 * 60_000);
      await check();
      vi.setSystemTime(now + 180 * 60_000);
      await check();
      expect(mocks.send).toHaveBeenCalledTimes(1);
      latest = new Date();
      await check();
      expect(mocks.send).toHaveBeenCalledTimes(1);
      vi.setSystemTime(now + 280 * 60_000);
      await check();
      expect(mocks.send).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips the backup tick when the bot already claimed the interval", async () => {
    const db = { $executeRaw: vi.fn().mockResolvedValue(0) };
    const cron = new CronController(
      ...([{}, {}, {}, {}, db, "secret"] as unknown as ConstructorParameters<
        typeof CronController
      >),
    );
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await cron.handleTick(
      {
        headers: { "x-cron-secret": "secret" },
        query: { scheduled: "1" },
      } as unknown as Request,
      res as unknown as Response,
      (err) => {
        throw err;
      },
    );
    expect(db.$executeRaw).toHaveBeenCalledOnce();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { skipped: true },
    });
  });

  it("does not resend an already claimed alert", async () => {
    const db = {
      $executeRaw: vi.fn().mockResolvedValue(0),
    } as unknown as PrismaClient;
    await notifyAdmin(db, "webhook", "Message");
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("tracks individual failures, continues other jobs and respects pauses", async () => {
    const prune = { deleteMany: async () => ({ count: 0 }) };
    const create = vi.fn().mockResolvedValue({});
    const settings = { reminders: true };
    const db = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      jobRun: { ...prune, create },
      conversationMessage: prune,
      processedMessage: { ...prune, count: async () => 0 },
      providerCall: { ...prune, count: async () => 0 },
      adminSettings: { findUnique: async () => settings },
    };
    const job = () => ({ execute: vi.fn().mockResolvedValue({ sent: 2 }) });
    const nudges = job(),
      recurring = job(),
      report = job(),
      boxes = job();
    nudges.execute.mockResolvedValue({ sent: 1, failures: 1 });
    recurring.execute.mockRejectedValueOnce(new Error("private details"));
    const cron = new CronController(
      ...([
        nudges,
        recurring,
        report,
        boxes,
        db,
        "secret",
      ] as unknown as ConstructorParameters<typeof CronController>),
    );
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const tick = () =>
      cron.handleTick(
        {
          headers: { "x-cron-secret": "secret" },
          query: {},
        } as unknown as Request,
        res as unknown as Response,
        (err) => {
          throw err;
        },
      );
    await tick();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        job: "nudges",
        processed: 1,
        failures: 1,
      }),
    });
    expect(JSON.stringify(mocks.send.mock.calls)).not.toContain(
      "private details",
    );
    settings.reminders = false;
    await tick();
    expect(res.status).toHaveBeenLastCalledWith(200);
    expect(nudges.execute).toHaveBeenCalledTimes(1);
    expect(boxes.execute).toHaveBeenCalledTimes(1);
    expect(recurring.execute).toHaveBeenCalledTimes(2);
  });
});
