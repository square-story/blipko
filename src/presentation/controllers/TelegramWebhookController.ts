import { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "crypto";
import { reserveAiMessage } from "../../data/repositories/aiQuota";
import { aiScope, measureCall } from "../../data/ai/usage";
import {
  ProcessIncomingMessageUseCase,
  type PreparedMessage,
} from "../../application/use-cases/ProcessIncomingMessage";
import { ProcessVoiceMessageUseCase } from "../../application/use-cases/ProcessVoiceMessage";
import { PrismaProcessedMessageRepository } from "../../data/repositories/PrismaProcessedMessageRepository";
import { TelegramMessageService } from "../../data/messaging/TelegramMessageService";
import { TelegramMediaService } from "../../data/messaging/TelegramMediaService";
import { GeminiParser } from "../../data/ai/GeminiParser";
import { OpenAIParser } from "../../data/ai/OpenAIParser";
import { FallbackAiParser } from "../../data/ai/FallbackAiParser";
import { OpenAiQueryAgent } from "../../data/ai/OpenAiQueryAgent";
import { OpenAiAssistantAgent } from "../../data/ai/OpenAiAssistantAgent";
import { AssistantWriteTools } from "../../application/use-cases/query/AssistantWriteTools";
import { PrismaPendingActionRepository } from "../../data/repositories/PrismaPendingActionRepository";
import { PrismaClarityScoreRepository } from "../../data/repositories/PrismaClarityScoreRepository";
import { PrismaCategoryMemoryRepository } from "../../data/repositories/PrismaCategoryMemoryRepository";
import { FinancialDataTools } from "../../application/use-cases/query/FinancialDataTools";
import { SarvamTranscriptionService } from "../../data/ai/SarvamTranscriptionService";
import { PrismaUserRepository } from "../../data/repositories/PrismaUserRepository";
import { PrismaExpenseRepository } from "../../data/repositories/PrismaExpenseRepository";
import { PrismaCategoryRepository } from "../../data/repositories/PrismaCategoryRepository";
import { PrismaBudgetConfigRepository } from "../../data/repositories/PrismaBudgetConfigRepository";
import { PrismaParseLogRepository } from "../../data/repositories/PrismaParseLogRepository";
import { PrismaIncomeRepository } from "../../data/repositories/PrismaIncomeRepository";
import { PrismaIncomeCategoryRepository } from "../../data/repositories/PrismaIncomeCategoryRepository";
import { PrismaRecurringRuleRepository } from "../../data/repositories/PrismaRecurringRuleRepository";
import { PrismaBoxRepository } from "../../data/repositories/PrismaBoxRepository";
import { PrismaConversationRepository } from "../../data/repositories/PrismaConversationRepository";
import { PrismaNudgeRepository } from "../../data/repositories/PrismaNudgeRepository";
import { SendBudgetNudgesUseCase } from "../../application/use-cases/SendBudgetNudges";
import { PostRecurringChargesUseCase } from "../../application/use-cases/PostRecurringCharges";
import { SendCycleReportUseCase } from "../../application/use-cases/SendCycleReport";
import { SendBoxTargetAlertsUseCase } from "../../application/use-cases/SendBoxTargetAlerts";
import { notifyAdmin } from "./adminAlerts";
import { CronController } from "./CronController";
import { prisma } from "../../data/prisma/client";
import { IMessagingPlatform } from "../../application/interfaces/IMessagingPlatform";
import { IProcessedMessageRepository } from "../../domain/repositories/IProcessedMessageRepository";
import {
  RunInTransaction,
  TxClient,
} from "../../domain/repositories/UnitOfWork";
import { logger } from "../../utils/logger";
import { env } from "../../config/env";

// ── Telegram Update shape ────────────────────────────────────────────────────

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from?: { id: number; username?: string; first_name?: string };
    chat: { id: number };
    text?: string;
    voice?: { file_id: string; duration?: number; mime_type?: string };
    audio?: { file_id: string; duration?: number; mime_type?: string };
    reply_to_message?: { message_id: number };
  };
  callback_query?: {
    id: string;
    from: { id: number; username?: string; first_name?: string };
    message?: { message_id: number; chat: { id: number } };
    data?: string;
  };
}

// ── Dependency wiring ────────────────────────────────────────────────────────

const messageService = new TelegramMessageService();
const mediaService = new TelegramMediaService();
const transcriptionService = new SarvamTranscriptionService();

const aiParser = new FallbackAiParser(new OpenAIParser(), new GeminiParser());

const runInTransaction: RunInTransaction = (fn) => prisma.$transaction(fn);
const processedMessageRepository = new PrismaProcessedMessageRepository(prisma);
const processVoiceMessage = new ProcessVoiceMessageUseCase(
  mediaService,
  transcriptionService,
);

function repositories(db: TxClient) {
  return {
    users: new PrismaUserRepository(db),
    expenses: new PrismaExpenseRepository(db),
    categories: new PrismaCategoryRepository(db),
    budgets: new PrismaBudgetConfigRepository(db),
    incomes: new PrismaIncomeRepository(db),
    recurring: new PrismaRecurringRuleRepository(db),
    boxes: new PrismaBoxRepository(db),
  };
}

function incoming(db: TxClient, messages: IMessagingPlatform) {
  const { users, expenses, categories, budgets, incomes, recurring, boxes } =
    repositories(db);
  const tools = new FinancialDataTools(
    users,
    expenses,
    incomes,
    budgets,
    recurring,
    categories,
    boxes,
  );
  const pending = new PrismaPendingActionRepository(db);
  const writes = new AssistantWriteTools(pending, expenses, categories, boxes);
  return new ProcessIncomingMessageUseCase(
    aiParser,
    users,
    expenses,
    categories,
    budgets,
    new PrismaParseLogRepository(db),
    incomes,
    new PrismaIncomeCategoryRepository(db),
    recurring,
    boxes,
    new PrismaConversationRepository(db),
    messages,
    new OpenAiQueryAgent(tools),
    (fn) => fn(db),
    env.WEB_APP_URL,
    new OpenAiAssistantAgent(tools, writes),
    pending,
    new PrismaCategoryMemoryRepository(db),
    new PrismaClarityScoreRepository(db),
  );
}

// ── Controller ───────────────────────────────────────────────────────────────

export class TelegramWebhookController {
  constructor(
    private readonly processIncomingMessage: ProcessIncomingMessageUseCase,
    private readonly processVoiceMessage: ProcessVoiceMessageUseCase,
    private readonly processedMessageRepository: IProcessedMessageRepository<IMessagingPlatform>,
    private readonly messageService: TelegramMessageService,
    private readonly webhookSecret?: string,
    private readonly botToken?: string,
  ) {}

  async registerBotCommands(): Promise<void> {
    if (!this.botToken) return;
    try {
      await fetch(
        `https://api.telegram.org/bot${this.botToken}/setMyCommands`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commands: [
              { command: "start", description: "Set up your budget" },
              {
                command: "status",
                description: "Your budget health this month",
              },
              { command: "report", description: "This month's summary" },
              {
                command: "recurring",
                description: "Manage repeating income/expenses",
              },
              { command: "boxes", description: "Your savings goals & funds" },
              { command: "settings", description: "Reminders & preferences" },
              { command: "help", description: "How to use the bot" },
            ],
          }),
        },
      );
      console.log("Telegram bot commands registered");
    } catch (err) {
      console.error("Failed to register bot commands:", err);
    }
  }

  async handleWebhook(req: Request, res: Response, next: NextFunction) {
    return aiScope.run({ calls: [], inputTokens: 0, outputTokens: 0 }, () =>
      this.processUpdate(req, res, next),
    );
  }

  private async processUpdate(req: Request, res: Response, next: NextFunction) {
    try {
      // Verify webhook secret if configured (timing-safe comparison)
      if (this.webhookSecret) {
        const incoming = req.headers["x-telegram-bot-api-secret-token"];
        if (typeof incoming !== "string") {
          res
            .status(403)
            .json({ success: false, message: "Forbidden", data: null });
          return;
        }
        const a = Buffer.from(incoming);
        const b = Buffer.from(this.webhookSecret);
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          res
            .status(403)
            .json({ success: false, message: "Forbidden", data: null });
          return;
        }
      }

      const update = req.body as TelegramUpdate;

      const cq = update.callback_query;
      const msg = update.message;
      const audio = msg?.voice ?? msg?.audio;
      if (!cq && !msg?.text && !audio) {
        res
          .status(200)
          .json({ success: true, message: "No actionable update" });
        return;
      }

      const chatId = cq?.from.id ?? msg?.chat.id;
      if (
        !Number.isSafeInteger(update.update_id) ||
        !Number.isSafeInteger(chatId)
      ) {
        res
          .status(400)
          .json({ success: false, message: "Invalid Telegram update" });
        return;
      }
      // A group chat is not an account identity. Do not consume a private
      // link token or send personal budget replies in a shared chat.
      if (
        Number(chatId) <= 0 ||
        (msg?.from && msg.from.id !== chatId) ||
        (cq?.message && cq.message.chat.id !== chatId)
      ) {
        res.status(200).json({ success: true, message: "Private chats only" });
        return;
      }
      const platformUserId = String(chatId);
      // Telegram retries an update with the same ID. Message IDs alone are
      // only unique within a chat. Keep the old callback prefix on rollout.
      const key = (cq ? "cb:" : "update:") + update.update_id;
      let toast: string | undefined;
      try {
        const [owner, settings] = await Promise.all([
          prisma.user.findUnique({
            where: { telegramId: platformUserId },
            select: { id: true, control: true },
          }),
          prisma.adminSettings.findUnique({ where: { id: 1 } }),
        ]);
        const control = owner?.control;
        if (control?.suspended) {
          res.status(200).json({ success: true });
          return;
        }
        if (await this.processedMessageRepository.isProcessed(key)) {
          await this.processedMessageRepository.deliverPending(
            key,
            this.messageService,
          );
          res.status(200).json({ success: true, message: "Already processed" });
          return;
        }
        await this.messageService.sendTypingIndicator(platformUserId);
        let reservedUser: string | undefined;
        const reserve = async (userId: string) => {
          if (reservedUser) return reservedUser === userId;
          const base = settings?.dailyLimit ?? env.AI_DAILY_MESSAGE_LIMIT;
          const limit =
            base &&
            owner?.id === userId &&
            control?.limitUntil &&
            control.limitUntil > new Date()
              ? (control.dailyLimit ?? base)
              : base;
          const used = await reserveAiMessage(prisma, userId, key, limit);
          logger.info("ai.quota", {
            userId,
            used,
            limit,
            allowed: used !== null,
          });
          if (used === null) return false;
          reservedUser = userId;
          const scope = aiScope.getStore();
          if (scope) scope.userId = userId;
          return true;
        };
        let transcribedText: string | undefined;
        let prepared: PreparedMessage | null = null;
        if (
          audio &&
          this.processVoiceMessage.enabled &&
          settings?.voice !== false
        ) {
          if (!owner) prepared = { kind: "unlinked", platformUserId };
          else if (!(await reserve(owner.id)))
            prepared = { kind: "limited", platformUserId };
          else {
            transcribedText = await measureCall(
              "sarvam",
              () => this.processVoiceMessage.transcribe(audio.file_id),
              { seconds: audio.duration },
            );
          }
        }
        if (!audio || transcribedText !== undefined) {
          prepared = await this.processIncomingMessage.prepare(
            {
              platformUserId,
              platformUsername:
                cq?.from.username ??
                msg?.from?.username ??
                msg?.from?.first_name,
              textMessage: cq?.data ?? transcribedText ?? msg?.text ?? "",
              callbackMessageId: cq?.message?.message_id?.toString(),
              callbackQueryId: cq?.id,
              replyToMessageId: msg?.reply_to_message?.message_id?.toString(),
            },
            reserve,
          );
        }
        const result = await this.processedMessageRepository.processOnce(
          key,
          platformUserId,
          reservedUser ??
            (prepared && "context" in prepared
              ? prepared.context.user.id
              : undefined),
          async (tx, replies) => {
            if (prepared) {
              const result = await incoming(tx, replies).apply(prepared);
              const account = await tx.user.findUnique({
                where: { telegramId: platformUserId },
                select: { id: true },
              });
              if (account) {
                await tx.$executeRaw`
                  INSERT INTO "DailyActivity" ("userId", day, telegram, blocked)
                  VALUES (${account.id}, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date, 1, ${prepared.kind === "limited" ? 1 : 0})
                  ON CONFLICT ("userId", day) DO UPDATE SET
                    "lastSeen" = CURRENT_TIMESTAMP, telegram = "DailyActivity".telegram + 1,
                    blocked = "DailyActivity".blocked + excluded.blocked`;
              }
              return result;
            }
            const response =
              'Voice messages are disabled — please type your expense instead, e.g. "chai 30".';
            await replies.sendMessage({ to: platformUserId, body: response });
            return {
              response,
              toast: undefined,
              parsed: { intent: "UNKNOWN" as const, confidence: 1 },
            };
          },
        );
        await this.processedMessageRepository.deliverPending(
          key,
          this.messageService,
        );
        toast = result?.toast;
        res.status(200).json({
          success: true,
          data: {
            response: result?.response,
            intent: result?.parsed.intent,
            transcribedText,
          },
        });
      } finally {
        // Record every reported model call, including fallbacks. A late
        // response must not add yesterday's tokens to a new quota window.
        const usage = aiScope.getStore();
        if (usage?.userId && usage.calls.length) {
          const userId = usage.userId;
          await prisma.providerCall
            .createMany({
              data: usage.calls.map((call) => ({ ...call, userId })),
            })
            .catch((err) =>
              logger.error("Could not record provider usage", { err }),
            );
        }
        if (usage?.userId && (usage.inputTokens || usage.outputTokens)) {
          await prisma.aiDailyUsage
            .updateMany({
              where: { userId: usage.userId, updateKeys: { has: key } },
              data: {
                inputTokens: { increment: usage.inputTokens },
                outputTokens: { increment: usage.outputTokens },
              },
            })
            .catch((err) =>
              logger.error("Could not record AI token totals", { err }),
            );
        }
        if (cq) await this.messageService.acknowledgeInteraction(cq.id, toast);
      }
    } catch (error) {
      void notifyAdmin(
        prisma,
        "webhook",
        "A Telegram update failed. Check delivery and provider health.",
      );
      logger.error("Webhook processing failed", {
        component: "telegram-webhook",
        updateId: (req.body as TelegramUpdate)?.update_id,
        err: error,
      });
      next(error);
    }
  }
}

export const telegramWebhookController = new TelegramWebhookController(
  incoming(prisma, messageService),
  processVoiceMessage,
  processedMessageRepository,
  messageService,
  env.TELEGRAM_WEBHOOK_SECRET,
  env.TELEGRAM_BOT_TOKEN,
);

const {
  users: userRepository,
  expenses: expenseRepository,
  categories: categoryRepository,
  budgets: budgetConfigRepository,
  incomes: incomeRepository,
  recurring: recurringRuleRepository,
  boxes: boxRepository,
} = repositories(prisma);
const nudgeRepository = new PrismaNudgeRepository(prisma);

export const sendBudgetNudges = new SendBudgetNudgesUseCase(
  userRepository,
  expenseRepository,
  budgetConfigRepository,
  nudgeRepository,
  incomeRepository,
  messageService,
  recurringRuleRepository,
);

export const postRecurringCharges = new PostRecurringChargesUseCase(
  recurringRuleRepository,
  expenseRepository,
  incomeRepository,
  userRepository,
  categoryRepository,
  messageService,
  runInTransaction,
  boxRepository,
);

export const sendCycleReport = new SendCycleReportUseCase(
  userRepository,
  expenseRepository,
  budgetConfigRepository,
  nudgeRepository,
  incomeRepository,
  messageService,
);

export const sendBoxTargetAlerts = new SendBoxTargetAlertsUseCase(
  userRepository,
  boxRepository,
  messageService,
);

export const cronController = new CronController(
  sendBudgetNudges,
  postRecurringCharges,
  sendCycleReport,
  sendBoxTargetAlerts,
  prisma,
  env.CRON_SECRET,
);
