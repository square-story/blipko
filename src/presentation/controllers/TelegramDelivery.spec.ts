import { randomInt, randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Request, Response } from "express";
import type { PrismaClient, Prisma } from "@prisma/client";

// Explicit opt-in only. Never implicitly use the developer's DATABASE_URL.
const url = process.env.BLIPKO_TEST_DATABASE_URL;
if (
  url &&
  !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)
) {
  throw new Error(
    "Telegram delivery tests require a local PostgreSQL database",
  );
}
describe.skipIf(!url)("Telegram webhook with PostgreSQL", () => {
  let db: PrismaClient;
  let controller: typeof import("./TelegramWebhookController").telegramWebhookController;
  const ids: string[] = [];
  const keys: string[] = [];
  const send = vi.fn();
  const parse = vi.fn();
  let nextId = randomInt(1_000_000, 2_000_000_000);

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("AI_DAILY_MESSAGE_LIMIT", "5");
    vi.stubEnv("ADMIN_TELEGRAM_CHAT_ID", "");
    vi.stubEnv(
      "AI_TOKEN_RATES_USD",
      JSON.stringify({ parser: { input: 1, output: 2 } }),
    );
    vi.stubEnv("AI_VOICE_USD_PER_MINUTE", "0.12");
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "test-secret");
    for (const key of [
      "TELEGRAM_BOT_TOKEN",
      "GEMINI_API_KEY",
      "OPENAI_API_KEY",
      "SARVAM_API_KEY",
    ])
      vi.stubEnv(key, "dummy");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Unexpected network request")),
    );
    const { TelegramMessageService } =
      await import("../../data/messaging/TelegramMessageService");
    const { FallbackAiParser } = await import("../../data/ai/FallbackAiParser");
    const service = TelegramMessageService.prototype;
    vi.spyOn(service, "sendTypingIndicator").mockResolvedValue();
    vi.spyOn(service, "acknowledgeInteraction").mockResolvedValue();
    vi.spyOn(service, "sendMessage").mockResolvedValue("20");
    vi.spyOn(service, "sendInteractiveMessage").mockImplementation(send);
    vi.spyOn(FallbackAiParser.prototype, "parseText").mockImplementation(parse);
    db = (await import("../../data/prisma/client")).prisma;
    controller = (await import("./TelegramWebhookController"))
      .telegramWebhookController;
  });

  beforeEach(() => {
    send.mockReset().mockResolvedValue("21");
    parse.mockReset().mockResolvedValue({
      transactions: [
        { intent: "EXPENSE", amount: 30, bucket: "WANTS", confidence: 1 },
      ],
    });
  });

  afterAll(async () => {
    await db.processedMessage.deleteMany({
      where: { messageId: { in: keys } },
    });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function user(data: Prisma.UserCreateInput = {}) {
    const row = await db.user.create({
      data: {
        telegramId: String(nextId++),
        monthlyIncome: 50000,
        hasOnboarded: true,
        ...data,
      },
    });
    ids.push(row.id);
    return row;
  }

  async function token(userId: string) {
    return (
      await db.telegramLinkToken.create({
        data: {
          userId,
          token: randomUUID(),
          expiresAt: new Date(Date.now() + 60000),
        },
      })
    ).token;
  }

  function message(chat: string | null, text = "chai 30") {
    return {
      update_id: nextId++,
      message: { chat: { id: Number(chat) }, message_id: 7, text },
    };
  }

  async function webhook(body: {
    update_id: number;
    callback_query?: unknown;
    message?: unknown;
  }) {
    keys.push((body.callback_query ? "cb:" : "update:") + body.update_id);
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await controller.handleWebhook(
      {
        headers: { "x-telegram-bot-api-secret-token": "test-secret" },
        body,
      } as Request,
      res as unknown as Response,
      (err) => {
        throw err;
      },
    );
    expect(res.status).toHaveBeenCalledWith(200);
    return res.json.mock.calls[0][0];
  }

  it("serializes quota reservations and reuses retries across the daily limit", async () => {
    const { reserveAiMessage } =
      await import("../../data/repositories/aiQuota");
    const u = await user();
    const used = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        reserveAiMessage(db, u.id, String(i), 3),
      ),
    );
    expect(used.filter((n) => n !== null).sort()).toEqual([1, 2, 3]);
    const where = { userId: u.id };
    const { updateKeys } = await db.aiDailyUsage.findUniqueOrThrow({ where });
    expect(await reserveAiMessage(db, u.id, updateKeys[0]!, 3)).toBe(3);
    expect(await db.dailyActivity.findFirstOrThrow({ where })).toMatchObject({
      credits: 3,
    });
    await db.aiDailyUsage.update({
      where,
      data: { day: new Date("2020-01-01"), inputTokens: 52, outputTokens: 17 },
    });
    expect(await reserveAiMessage(db, u.id, "today", 3)).toBe(1);
    expect(await reserveAiMessage(db, u.id, "disabled", 0)).toBeNull();
    expect(await db.aiDailyUsage.findUniqueOrThrow({ where })).toMatchObject({
      inputTokens: 0,
      outputTokens: 0,
    });
  });

  it("counts multiple model calls per message without charging a delivered retry twice", async () => {
    const { recordTokenUsage } = await import("../../data/ai/usage");
    const [a, b] = await Promise.all([user(), user()]);
    parse.mockImplementation(async (text: string) => {
      recordTokenUsage("parser", text === "lunch" ? 60 : 10, 2);
      await Promise.resolve();
      recordTokenUsage("assistant", 20, 5);
      return { transactions: [{ intent: "STATUS", confidence: 1 }] };
    });
    const first = message(a.telegramId, "lunch");
    await Promise.all([
      webhook(first),
      webhook(message(b.telegramId, "coffee")),
    ]);
    await webhook(first);
    expect(
      await db.dailyActivity.findFirstOrThrow({ where: { userId: a.id } }),
    ).toMatchObject({ credits: 1, telegram: 1 });
    const calls = await db.providerCall.findMany({ where: { userId: a.id } });
    expect(calls).toHaveLength(2);
    expect(calls.find((c) => c.model === "parser")?.estimatedUsd).toBeCloseTo(
      0.000064,
      8,
    );
    expect(calls.find((c) => c.model === "assistant")?.estimatedUsd).toBeNull();
    const read = (userId: string) =>
      db.aiDailyUsage.findUniqueOrThrow({ where: { userId } });
    expect(await read(a.id)).toMatchObject({
      inputTokens: 80,
      outputTokens: 7,
      updateKeys: [`update:${first.update_id}`],
    });
    expect(await read(b.id)).toMatchObject({
      inputTokens: 30,
      outputTokens: 7,
    });
    await webhook(message(a.telegramId, "tea"));
    expect(await read(a.id)).toMatchObject({
      inputTokens: 110,
      outputTokens: 14,
    });
  });

  it("honors suspension and temporary limits without affecting command access after reactivation", async () => {
    const u = await user({
      control: {
        create: {
          suspended: true,
          dailyLimit: 0,
          limitUntil: new Date(Date.now() + 3600000),
        },
      },
    });
    await webhook(message(u.telegramId));
    expect(await db.dailyActivity.count({ where: { userId: u.id } })).toBe(0);
    await db.accountControl.update({
      where: { userId: u.id },
      data: { suspended: false },
    });
    expect((await webhook(message(u.telegramId))).data.response).toContain(
      "Daily AI limit",
    );
    expect((await webhook(message(u.telegramId, "/status"))).data.intent).toBe(
      "STATUS",
    );
    expect(parse).not.toHaveBeenCalled();
    expect(
      await db.dailyActivity.findFirstOrThrow({ where: { userId: u.id } }),
    ).toMatchObject({ blocked: 1, credits: 0 });
    await db.accountControl.update({
      where: { userId: u.id },
      data: { limitUntil: new Date(0) },
    });
    await webhook(message(u.telegramId));
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("blocks text and voice before provider calls but leaves commands and other accounts available", async () => {
    const u = await user();
    const { reserveAiMessage } =
      await import("../../data/repositories/aiQuota");
    for (let i = 0; i < 5; i++) await reserveAiMessage(db, u.id, String(i), 5);
    const { ProcessVoiceMessageUseCase } =
      await import("../../application/use-cases/ProcessVoiceMessage");
    const voice = vi
      .spyOn(ProcessVoiceMessageUseCase.prototype, "transcribe")
      .mockResolvedValue("chai 30");
    try {
      expect((await webhook(message(u.telegramId))).data.response).toContain(
        "Daily AI limit",
      );
      const audio = (id: number) => ({
        update_id: nextId++,
        message: {
          chat: { id },
          message_id: 7,
          voice: { file_id: "abc", duration: 30 },
        },
      });
      expect(
        (await webhook(audio(Number(u.telegramId)))).data.response,
      ).toContain("Daily AI limit");
      await webhook(audio(nextId++));
      expect(voice).not.toHaveBeenCalled();
      expect(
        (await webhook(message(u.telegramId, "/status"))).data.intent,
      ).toBe("STATUS");
      expect(parse).not.toHaveBeenCalled();
      const other = await user();
      await webhook(audio(Number(other.telegramId)));
      expect(
        await db.providerCall.findFirstOrThrow({
          where: { userId: other.id, model: "sarvam" },
        }),
      ).toMatchObject({
        voiceSeconds: 30,
        estimatedUsd: expect.closeTo(0.06, 8),
        failed: false,
      });
      expect(parse).toHaveBeenCalledTimes(1);
      expect(
        (
          await db.aiDailyUsage.findUniqueOrThrow({
            where: { userId: other.id },
          })
        ).updateKeys,
      ).toHaveLength(1);
    } finally {
      voice.mockRestore();
    }
  });

  it("isolates two chats with equal incoming and confirmation IDs and tolerates concurrent retries", async () => {
    const a = await user(),
      b = await user();
    const one = message(a.telegramId),
      two = message(b.telegramId);
    await Promise.all([webhook(one), webhook(two), webhook(one)]);
    await webhook(two);
    for (const u of [a, b]) {
      const rows = await db.expense.findMany({ where: { userId: u.id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.confirmationMessageId).toBe("21");
    }
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("rolls back both the receipt and prior writes on a mid-batch failure", async () => {
    const u = await user();
    const update = message(u.telegramId);
    const { PrismaExpenseRepository } =
      await import("../../data/repositories/PrismaExpenseRepository");
    const create = PrismaExpenseRepository.prototype.create;
    const spy = vi
      .spyOn(PrismaExpenseRepository.prototype, "create")
      .mockImplementationOnce(create)
      .mockRejectedValueOnce(new Error("interrupted batch"));
    const expense = {
      intent: "EXPENSE",
      amount: 30,
      bucket: "WANTS",
      confidence: 1,
    };
    parse.mockResolvedValue({ transactions: [expense, expense] });
    await expect(webhook(update)).rejects.toThrow("interrupted batch");
    spy.mockRestore();
    const where = { userId: u.id };
    expect(await db.expense.count({ where })).toBe(0);
    expect(
      await db.processedMessage.count({
        where: { messageId: "update:" + update.update_id },
      }),
    ).toBe(0);
    expect(send).not.toHaveBeenCalled();
    await webhook(update);
    await webhook(update);
    expect(await db.expense.count({ where })).toBe(2);
  });

  it("resumes a failed reply after commit without re-parsing or writing twice", async () => {
    const u = await user();
    const update = message(u.telegramId);
    send.mockRejectedValueOnce(new Error("Telegram unavailable"));
    await expect(webhook(update)).rejects.toThrow("Telegram unavailable");
    const where = { userId: u.id };
    expect(await db.expense.count({ where })).toBe(1);
    await Promise.all([webhook(update), webhook(update)]);
    expect(parse).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(await db.expense.findMany({ where })).toMatchObject([
      { confirmationMessageId: "21" },
    ]);
    expect(
      await db.processedMessage.findUnique({
        where: { messageId: "update:" + update.update_id },
      }),
    ).toMatchObject({ replies: null, userId: null });
  });

  it("retries a failed callback without losing the action or applying it twice", async () => {
    const u = await user();
    const box = await db.box.create({ data: { userId: u.id, name: "Goa" } });
    const action = await db.pendingAction.create({
      data: {
        userId: u.id,
        kind: "BOX_MOVE",
        summary: "Add to Goa",
        payload: { boxName: "Goa", amount: 100, direction: "IN" },
        expiresAt: new Date(Date.now() + 60000),
      },
    });
    const callback = {
      update_id: nextId++,
      callback_query: {
        id: randomUUID(),
        from: { id: Number(u.telegramId) },
        data: `act:${action.id}:y`,
      },
    };
    const { PrismaBoxRepository } =
      await import("../../data/repositories/PrismaBoxRepository");
    const spy = vi
      .spyOn(PrismaBoxRepository.prototype, "addEntry")
      .mockRejectedValueOnce(new Error("failed callback"));
    await expect(webhook(callback)).rejects.toThrow("failed callback");
    spy.mockRestore();
    expect(
      (await db.pendingAction.findUniqueOrThrow({ where: { id: action.id } }))
        .consumedAt,
    ).toBeNull();
    await webhook(callback);
    await webhook(callback);
    expect(await db.boxEntry.count({ where: { boxId: box.id } })).toBe(1);
  });

  it("retries voice transcription and skips it after a successful delivery", async () => {
    const u = await user();
    const { ProcessVoiceMessageUseCase } =
      await import("../../application/use-cases/ProcessVoiceMessage");
    const voice = vi
      .spyOn(ProcessVoiceMessageUseCase.prototype, "transcribe")
      .mockRejectedValueOnce(new Error("voice offline"))
      .mockResolvedValue("chai 30");
    const update = {
      update_id: nextId++,
      message: {
        chat: { id: Number(u.telegramId) },
        message_id: 7,
        voice: { file_id: "a" },
      },
    };
    await expect(webhook(update)).rejects.toThrow("voice offline");
    await webhook(update);
    await webhook(update);
    expect(voice).toHaveBeenCalledTimes(2);
    voice.mockRestore();
    expect(await db.expense.count({ where: { userId: u.id } })).toBe(1);
  });

  it("does not forward a queued reply to a disconnected chat", async () => {
    const u = await user();
    const update = message(u.telegramId);
    send.mockRejectedValueOnce(new Error("offline"));
    await expect(webhook(update)).rejects.toThrow("offline");
    await db.user.update({ where: { id: u.id }, data: { telegramId: null } });
    await webhook(update);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("rejects a group link and consumes a private link only once under contention", async () => {
    const u = await user({ telegramId: null });
    const start = "/start " + (await token(u.id));
    await webhook(message("-42", start));
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: u.id } })).telegramId,
    ).toBeNull();
    const results = await Promise.all([
      webhook(message(String(nextId++), start)),
      webhook(message(String(nextId++), start)),
    ]);
    expect(
      results.filter((r) => r.data.response.includes("Account linked")),
    ).toHaveLength(1);
  });

  it("does not resend the batch summary when only the follow-up failed", async () => {
    const u = await user();
    const update = message(u.telegramId, "chai 30, something 50");
    parse.mockResolvedValue({
      transactions: [
        { intent: "EXPENSE", amount: 30, bucket: "WANTS", confidence: 1 },
        { intent: "EXPENSE", amount: 50, confidence: 0.2 },
      ],
    });
    send
      .mockResolvedValueOnce("37")
      .mockRejectedValueOnce(new Error("follow-up failed"))
      .mockResolvedValueOnce("38");
    await expect(webhook(update)).rejects.toThrow("follow-up failed");
    await webhook(update);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[1]).toEqual(send.mock.calls[2]);
    expect(
      await db.expense.findMany({ where: { userId: u.id } }),
    ).toMatchObject([{ confirmationMessageId: "37" }]);
    expect(await db.parseLog.count({ where: { userId: u.id } })).toBe(1);
  });

  it("keeps confirmations scoped to the owner of the staged transaction or rule", async () => {
    const a = await user(),
      b = await user();
    const log = await db.parseLog.create({
      data: {
        userId: a.id,
        rawText: "chai 30",
        parsed: { amount: 30, confidence: 0.3 },
      },
    });
    const rule = await db.recurringRule.create({
      data: { userId: a.id, kind: "EXPENSE", amount: 30, dayOfMonth: 3 },
    });
    await webhook(message(b.telegramId, `bkt:${log.id}:WANTS`));
    await webhook(message(b.telegramId, `rec:${rule.id}:yes`));
    expect(
      await db.expense.count({ where: { userId: { in: [a.id, b.id] } } }),
    ).toBe(0);
    expect(
      (await db.recurringRule.findUniqueOrThrow({ where: { id: rule.id } }))
        .lastPostedKey,
    ).toBeNull();
  });

  it("can log immediately after linking from the extras dialog", async () => {
    const u = await user({
      telegramId: null,
      email: randomUUID() + "@example.invalid",
      hasOnboarded: false,
      onboardingStep: "extras",
    });
    const chat = String(nextId++);
    await webhook(message(chat, "/start " + (await token(u.id))));
    await webhook(message(chat));
    expect(await db.user.findUnique({ where: { id: u.id } })).toMatchObject({
      hasOnboarded: true,
      onboardingStep: null,
      telegramId: chat,
    });
    expect(await db.expense.count({ where: { userId: u.id } })).toBe(1);
  });

  it("leaves both web accounts intact when a chat is already linked", async () => {
    const a = await user({ email: randomUUID() + "@example.invalid" });
    const b = await user({
      email: randomUUID() + "@example.invalid",
      telegramId: null,
    });
    const result = await webhook(
      message(a.telegramId, "/start " + (await token(b.id))),
    );
    expect(result.data.response).toContain("Couldn't link");
    expect(await db.user.findUnique({ where: { id: a.id } })).toMatchObject({
      telegramId: a.telegramId,
    });
    expect(await db.user.findUnique({ where: { id: b.id } })).toMatchObject({
      telegramId: null,
    });
    expect(parse).not.toHaveBeenCalled();
  });

  it("keeps both sets of named records, references and balances when linking a legacy chat", async () => {
    const legacy = await user({ monthlyIncome: 25000 });
    const target = await user({
      telegramId: null,
      email: randomUUID() + "@example.invalid",
    });
    for (const u of [target, legacy]) {
      const userId = u.id;
      const cat = await db.category.create({
        data: { userId, name: "Travel", bucket: "WANTS" },
      });
      const box = await db.box.create({
        data: { userId, name: "Trip", categoryId: cat.id },
      });
      await db.boxEntry.create({
        data: {
          userId,
          boxId: box.id,
          amount: 100,
          direction: "IN",
          source: "MANUAL",
        },
      });
      await db.recurringRule.create({
        data: { userId, kind: "BOX", boxId: box.id, amount: 25, dayOfMonth: 2 },
      });
      const ic = await db.incomeCategory.create({
        data: { userId, name: "Return", countsAsEarnings: u === target },
      });
      await db.income.create({
        data: {
          userId,
          categoryId: ic.id,
          amount: 200,
          rawText: "return",
          confidence: 1,
        },
      });
      await db.categoryMemory.create({
        data: {
          userId,
          phraseKey: "travel",
          phrase: "travel",
          categoryId: cat.id,
        },
      });
      await db.clarityScore.create({
        data: { userId, cycleKey: "2026-12-01", score: 4 },
      });
    }
    await webhook(
      message(legacy.telegramId, "/start " + (await token(target.id))),
    );
    const where = { userId: target.id };
    expect(await db.user.findUnique({ where: { id: legacy.id } })).toBeNull();
    const boxes = await db.box.findMany({
      where,
      include: { entries: true, recurringRules: true, category: true },
    });
    expect(boxes).toHaveLength(2);
    for (const box of boxes) {
      expect(box.category?.userId).toBe(target.id);
      expect(box.entries).toMatchObject([{ userId: target.id }]);
      expect(Number(box.entries[0]?.amount)).toBe(100);
      expect(box.recurringRules).toMatchObject([{ userId: target.id }]);
    }
    const income = await db.income.findMany({
      where,
      include: { category: true },
    });
    expect(income.map((i) => i.category?.countsAsEarnings).sort()).toEqual([
      false,
      true,
    ]);
    expect(await db.categoryMemory.count({ where })).toBe(1);
    expect(await db.clarityScore.count({ where })).toBe(1);
  });
});
