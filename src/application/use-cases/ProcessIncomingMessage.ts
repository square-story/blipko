import { withCurrency } from "./budgetMath";
import {
  IAiParser,
  ConversationTurn,
  CategoryHint,
} from "../../domain/services/IAiParser";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { IExpenseRepository } from "../../domain/repositories/IExpenseRepository";
import { ICategoryRepository } from "../../domain/repositories/ICategoryRepository";
import { IBudgetConfigRepository } from "../../domain/repositories/IBudgetConfigRepository";
import { IParseLogRepository } from "../../domain/repositories/IParseLogRepository";
import { IIncomeRepository } from "../../domain/repositories/IIncomeRepository";
import { IIncomeCategoryRepository } from "../../domain/repositories/IIncomeCategoryRepository";
import { IRecurringRuleRepository } from "../../domain/repositories/IRecurringRuleRepository";
import { IBoxRepository } from "../../domain/repositories/IBoxRepository";
import { IConversationRepository } from "../../domain/repositories/IConversationRepository";
import { RunInTransaction } from "../../domain/repositories/UnitOfWork";
import { IFinancialQueryAgent } from "../../domain/services/IFinancialQueryAgent";
import { IMessagingPlatform } from "../interfaces/IMessagingPlatform";
import {
  ParsedData,
  ParsedBatch,
  ParsedBucket,
} from "../../domain/entities/ParsedData";
import {
  MessageProcessor,
  ProcessContext,
  ProcessOutput,
} from "./processors/MessageProcessor";
import { ConfirmBucketProcessor } from "./processors/ConfirmBucketProcessor";
import { RecurringConfirmProcessor } from "./processors/RecurringConfirmProcessor";
import {
  ConnectAccountProcessor,
  buildConnectHandoff,
} from "./processors/ConnectAccountProcessor";
import { SettingsProcessor } from "./processors/SettingsProcessor";
import { HelpProcessor } from "./processors/HelpProcessor";
import { StatusProcessor } from "./processors/StatusProcessor";
import { ReportProcessor } from "./processors/ReportProcessor";
import { UndoProcessor } from "./processors/UndoProcessor";
import { BatchProcessor } from "./processors/BatchProcessor";
import { ExpenseProcessor } from "./processors/ExpenseProcessor";
import { IncomeProcessor } from "./processors/IncomeProcessor";
import { RecurringSetupProcessor } from "./processors/RecurringSetupProcessor";
import { QueryProcessor } from "./processors/QueryProcessor";
import { AssistantProcessor } from "./processors/AssistantProcessor";
import { PendingActionProcessor } from "./processors/PendingActionProcessor";
import { IAssistantAgent } from "../../domain/services/IAssistantAgent";
import { IPendingActionRepository } from "../../domain/repositories/IPendingActionRepository";
import { FallbackProcessor } from "./processors/FallbackProcessor";
import { zonedYmd } from "../../utils/time";
import { logger } from "../../utils/logger";
import { BoxProcessor } from "./processors/BoxProcessor";
import { BoxCommandProcessor } from "./processors/BoxCommandProcessor";
import { RecurringCommandProcessor } from "./processors/RecurringCommandProcessor";
import { TransactionActionProcessor } from "./processors/TransactionActionProcessor";
import { TransactionReplyProcessor } from "./processors/TransactionReplyProcessor";
import { resolveByConfirmationMessage } from "./transactionActions";
import { CarryPromptProcessor } from "./processors/CarryPromptProcessor";
import { CarryAmountProcessor } from "./processors/CarryAmountProcessor";
import { parseBareAmount } from "./carryFlow";
import { parsePhraseAmount } from "./fastPath";
import { uniqueLeafCategories } from "./categoryHints";
import { ICategoryMemoryRepository } from "../../domain/repositories/ICategoryMemoryRepository";
import { applyCategoryMemory } from "./categoryMemory";
import { IClarityScoreRepository } from "../../domain/repositories/IClarityScoreRepository";
import { BalanceProcessor } from "./processors/BalanceProcessor";
import { ClarityScoreProcessor } from "./processors/ClarityScoreProcessor";

export interface ProcessIncomingMessageInput {
  platformUserId: string;
  textMessage: string;
  platformUsername?: string | undefined;
  replyToMessageId?: string | undefined;
  // The message_id of the inline-keyboard message, when this is a button press —
  // lets processors edit that message in place (e.g. multi-select toggles).
  callbackMessageId?: string | undefined;
  // The callback_query id, so a handler can ack the tap with a toast.
  callbackQueryId?: string | undefined;
}

export interface ProcessIncomingMessageOutput {
  response: string;
  parsed: ParsedData;
  // Optional toast to show on the tapped inline button (callbacks only).
  toast?: string | undefined;
}

export type PreparedMessage =
  | { kind: "link"; platformUserId: string; token: string }
  | { kind: "limited"; platformUserId: string }
  | { kind: "currencyMismatch"; platformUserId: string; currency: string }
  | { kind: "unlinked"; platformUserId: string }
  | { kind: "pre" | "post"; context: ProcessContext };

export class ProcessIncomingMessageUseCase {
  // Processors that run before AI parsing (button callbacks, onboarding).
  private readonly preParseProcessors: MessageProcessor[];
  // Processors that run after AI parsing.
  private readonly postParseProcessors: MessageProcessor[];

  constructor(
    private readonly aiParser: IAiParser,
    private readonly userRepository: IUserRepository,
    private readonly expenseRepository: IExpenseRepository,
    private readonly categoryRepository: ICategoryRepository,
    private readonly budgetConfigRepository: IBudgetConfigRepository,
    private readonly parseLogRepository: IParseLogRepository,
    private readonly incomeRepository: IIncomeRepository,
    private readonly incomeCategoryRepository: IIncomeCategoryRepository,
    private readonly recurringRuleRepository: IRecurringRuleRepository,
    private readonly boxRepository: IBoxRepository,
    private readonly conversationRepository: IConversationRepository,
    private readonly messageService: IMessagingPlatform,
    private readonly queryAgent: IFinancialQueryAgent,
    private readonly runTransaction: RunInTransaction,
    private readonly webAppUrl: string,
    // Null when the assistant lane is off — QueryProcessor then answers as before.
    private readonly assistantAgent: IAssistantAgent | null = null,
    // NOT gated on the assistant lane: pending actions also back the
    // carry-forward "different amount" step, which ships either way.
    private readonly pendingActionRepository: IPendingActionRepository | null = null,
    private readonly categoryMemoryRepository: ICategoryMemoryRepository | null = null,
    private readonly clarityScoreRepository: IClarityScoreRepository | null = null,
  ) {
    this.preParseProcessors = [
      // Confirmations for assistant-proposed writes. First, and before any AI:
      // a button press is an answer to a question already asked. Gated on the
      // AGENT, not the repository — the repository also backs carry-forward.
      ...(pendingActionRepository && assistantAgent
        ? [
            new PendingActionProcessor(
              pendingActionRepository,
              expenseRepository,
              categoryRepository,
              boxRepository,
              recurringRuleRepository,
              messageService,
              incomeCategoryRepository,
              categoryMemoryRepository,
            ),
          ]
        : []),
      // Cycle-start carry-forward: the car: buttons, then the typed amount they
      // can lead to. Before the transaction handlers because a bare number is
      // ambiguous and the staged request is the only thing that disambiguates it.
      ...(pendingActionRepository
        ? [
            new CarryPromptProcessor(
              {
                userRepository,
                expenseRepository,
                incomeRepository,
                incomeCategoryRepository,
                categoryRepository,
                boxRepository,
              },
              pendingActionRepository,
              messageService,
            ),
            new CarryAmountProcessor(pendingActionRepository, messageService),
          ]
        : []),
      new TransactionActionProcessor(
        expenseRepository,
        incomeRepository,
        categoryRepository,
        budgetConfigRepository,
        parseLogRepository,
        messageService,
        categoryMemoryRepository,
      ),
      new ConfirmBucketProcessor(
        parseLogRepository,
        expenseRepository,
        categoryRepository,
        budgetConfigRepository,
        incomeRepository,
        messageService,
        recurringRuleRepository,
      ),
      new RecurringConfirmProcessor(
        recurringRuleRepository,
        expenseRepository,
        incomeRepository,
        categoryRepository,
        messageService,
        runTransaction,
        boxRepository,
      ),
      // The 1–5 tap sent after each cycle report.
      ...(clarityScoreRepository
        ? [new ClarityScoreProcessor(clarityScoreRepository)]
        : []),
      new ConnectAccountProcessor(messageService, webAppUrl),
      new SettingsProcessor(userRepository, messageService),
      new HelpProcessor(messageService, webAppUrl),
      new StatusProcessor(
        expenseRepository,
        budgetConfigRepository,
        incomeRepository,
        messageService,
        recurringRuleRepository,
      ),
      // "balance 12400" and its bal: gap buttons. Needs the pending repo to
      // stage the gap, the same rule as the carry processors.
      ...(pendingActionRepository
        ? [
            new BalanceProcessor(
              {
                userRepository,
                expenseRepository,
                incomeRepository,
                incomeCategoryRepository,
                categoryRepository,
                boxRepository,
              },
              pendingActionRepository,
              messageService,
            ),
          ]
        : []),
      new ReportProcessor(
        expenseRepository,
        budgetConfigRepository,
        incomeRepository,
        messageService,
      ),
      new BoxCommandProcessor(boxRepository, messageService),
      new RecurringCommandProcessor(recurringRuleRepository, messageService),
      new UndoProcessor(
        expenseRepository,
        categoryRepository,
        budgetConfigRepository,
        incomeRepository,
        messageService,
      ),
    ];
    this.postParseProcessors = [
      new TransactionReplyProcessor(
        expenseRepository,
        incomeRepository,
        categoryRepository,
        budgetConfigRepository,
        parseLogRepository,
        messageService,
        categoryMemoryRepository,
      ),
      new StatusProcessor(
        expenseRepository,
        budgetConfigRepository,
        incomeRepository,
        messageService,
        recurringRuleRepository,
      ),
      new UndoProcessor(
        expenseRepository,
        categoryRepository,
        budgetConfigRepository,
        incomeRepository,
        messageService,
      ),
      new BatchProcessor(
        expenseRepository,
        categoryRepository,
        budgetConfigRepository,
        parseLogRepository,
        incomeRepository,
        messageService,
      ),
      new ExpenseProcessor(
        expenseRepository,
        categoryRepository,
        budgetConfigRepository,
        parseLogRepository,
        incomeRepository,
        boxRepository,
        messageService,
        recurringRuleRepository,
      ),
      new IncomeProcessor(
        incomeRepository,
        budgetConfigRepository,
        messageService,
      ),
      new RecurringSetupProcessor(
        recurringRuleRepository,
        categoryRepository,
        messageService,
      ),
      new BoxProcessor(boxRepository, messageService),
      // Assistant lane first; it yields when unconfigured so QueryProcessor
      // stays the answer path until the lane is switched on.
      new AssistantProcessor(this.assistantAgent, messageService, webAppUrl),
      new QueryProcessor(queryAgent, messageService, webAppUrl),
      new FallbackProcessor(messageService),
    ];
  }

  async execute(
    payload: ProcessIncomingMessageInput,
  ): Promise<ProcessIncomingMessageOutput> {
    return this.apply(await this.prepare(payload));
  }

  // Read and parse before taking a database connection for the write transaction.
  async prepare(
    payload: ProcessIncomingMessageInput,
    reserveAi?: (userId: string) => Promise<boolean>,
  ): Promise<PreparedMessage> {
    const { platformUserId } = payload;
    const token = payload.textMessage.trim().match(/^\/start\s+(\S+)$/i)?.[1];
    if (token) return { kind: "link", platformUserId, token };
    const user = await this.userRepository.findByTelegramId(platformUserId);
    if (!user) return { kind: "unlinked", platformUserId };

    // A symbol on a remembered phrase or /balance must never silently
    // relabel money. Blipko keeps a single account currency.
    const symbols: Record<string, string> = {
      "₹": "INR",
      $: "USD",
      "€": "EUR",
      "£": "GBP",
    };
    const markers =
      payload.textMessage.match(
        /(?:[₹$€£]|\b(?:INR|GBP|EUR|USD))(?=\s*\d)|(?<=\d)\s*(?:INR|GBP|EUR|USD)\b/gi,
      ) ?? [];
    if (
      user.currency &&
      markers.some(
        (marker) =>
          (symbols[marker] ?? marker.trim().toUpperCase()) !== user.currency,
      )
    ) {
      return {
        kind: "currencyMismatch",
        platformUserId,
        currency: user.currency,
      };
    }

    const historyRows = await this.conversationRepository.getRecent(user.id, 6);
    const history: ConversationTurn[] = historyRows.map((h) => ({
      role: h.role === "model" ? "model" : "user",
      content: h.content,
    }));

    // If the user replied to a transaction's confirmation message, resolve which
    // transaction so the reply/edit processors can gate on it synchronously.
    const replyTarget = payload.replyToMessageId
      ? await resolveByConfirmationMessage(
          {
            expenseRepository: this.expenseRepository,
            incomeRepository: this.incomeRepository,
            categoryRepository: this.categoryRepository,
            budgetConfigRepository: this.budgetConfigRepository,
            // Lookup only — this path never edits a category, so nothing to learn.
            categoryMemoryRepository: null,
          },
          user.id,
          payload.replyToMessageId,
        )
      : null;

    // Only for messages that are nothing but a number — the one shape that is
    // ambiguous between "carry this much" and "log this expense". Everything
    // else skips the query.
    const carryPrompt =
      this.pendingActionRepository && parseBareAmount(payload.textMessage)
        ? await this.pendingActionRepository.findLiveByKindForUser(
            user.id,
            "CARRY_AMOUNT",
          )
        : null;

    const context: ProcessContext = {
      user,
      platformUserId: payload.platformUserId,
      textMessage: payload.textMessage,
      replyToMessageId: payload.replyToMessageId,
      callbackMessageId: payload.callbackMessageId,
      callbackQueryId: payload.callbackQueryId,
      replyTarget: replyTarget ?? undefined,
      carryPrompt: carryPrompt ?? undefined,
      conversationHistory: history,
    };

    if (this.preParseProcessors.some((p) => p.canHandle(context))) {
      return { kind: "pre", context };
    }

    // AI parse with the user's category lists as context.
    const [categories, incomeCategories] = await Promise.all([
      this.loadCategoryHints(user.id),
      this.incomeCategoryRepository.findAllForUser(user.id),
    ]);
    context.incomeCategories = incomeCategories;

    // A phrase the user has already corrected once needs no model: the answer
    // is in CategoryMemory, and parsing "chai 30" again costs ~2k input tokens
    // and a round-trip to rebuild it. Everything else goes to the parser.
    const remembered = await this.rememberedExpense(
      user.id,
      payload.textMessage,
      user.currency,
    );
    if (!remembered && reserveAi && !(await reserveAi(user.id)))
      return { kind: "limited", platformUserId };
    const batch =
      remembered ??
      (await this.aiParser.parseText(payload.textMessage, {
        categories,
        incomeCategories: incomeCategories.map((c) => c.name),
        history,
        currency: user.currency,
        today: zonedYmd(new Date(), user.timezone),
        assistantMode: this.assistantAgent !== null,
      }));

    // Apply what the user taught us by correcting a category before anything
    // branches. context.parsed below is the SAME object as transactions[0], so
    // mutating here reaches both the single and batch paths with no duplicate
    // code — and ExpenseProcessor/BatchProcessor then resolve the corrected
    // name against the DB exactly as if the model had produced it.
    await applyCategoryMemory(
      this.categoryMemoryRepository,
      user.id,
      batch.transactions,
    );

    if (batch.transactions.length >= 2) {
      // Multiple transactions in one message → BatchProcessor.
      context.parsedBatch = batch;
    } else {
      // Single transaction → today's behavior, byte-for-byte.
      context.parsed = batch.transactions[0] ?? {
        intent: "UNKNOWN",
        confidence: 0,
      };
    }

    return { kind: "post", context };
  }

  // The webhook binds this phase to the same transaction as its delivery receipt.
  async apply(
    prepared: PreparedMessage,
  ): Promise<ProcessIncomingMessageOutput> {
    const unknown = { intent: "UNKNOWN" as const, confidence: 1 };
    if (prepared.kind === "link") {
      const { platformUserId, token } = prepared;
      const linked = await this.userRepository.linkTelegramByToken(
        token,
        platformUserId,
      );
      const response = linked
        ? '✅ Account linked! Text me what you spend — like "chai 30" — and I’ll track your budget.'
        : "Couldn't link this account. Check that Telegram isn't connected to another account, then open a fresh link from your dashboard.";
      await this.messageService.sendMessage({
        to: platformUserId,
        body: response,
      });
      return { response, parsed: unknown };
    }
    if (prepared.kind === "limited" || prepared.kind === "currencyMismatch") {
      const response =
        prepared.kind === "limited"
          ? "Daily AI limit reached. Try again after midnight UTC. You can still use /status, /report and the dashboard."
          : `Your account uses ${prepared.currency}. Please enter the amount in ${prepared.currency}. No currency conversion was applied.`;
      await this.messageService.sendMessage({
        to: prepared.platformUserId,
        body: response,
      });
      return { response, parsed: unknown };
    }
    if (prepared.kind === "unlinked") {
      const { body, rows } = buildConnectHandoff(this.webAppUrl);
      await this.messageService.sendInteractiveMessage(
        prepared.platformUserId,
        body,
        rows,
      );
      return { response: body, parsed: unknown };
    }

    const { context } = prepared;
    const processors =
      prepared.kind === "pre"
        ? this.preParseProcessors
        : this.postParseProcessors;
    const processor = processors.find((p) => p.canHandle(context));
    if (!processor)
      throw new Error("No processor handled the prepared message");
    const output = await withCurrency(context.user, () =>
      processor.process(context),
    );
    await this.recordExchange(context.user.id, context.textMessage, output);
    return output;
  }

  // The reflex path. Both halves are firmer than a model's guess — the amount
  // comes from a strict regex, the category from a correction the user made by
  // hand — so the result is shaped to look exactly like a parse and flows
  // through the same processors, with no branch of its own downstream.
  //
  // Null means "not this shape, or never taught": parse it normally. The
  // repository already refuses group and box-linked categories on our behalf,
  // so a hit here can never mis-file box money.
  private async rememberedExpense(
    userId: string,
    text: string,
    currency: string,
  ): Promise<ParsedBatch | null> {
    if (!this.categoryMemoryRepository) return null;

    const match = parsePhraseAmount(text);
    if (!match) return null;

    const hit = await this.categoryMemoryRepository.findForPhrase(
      userId,
      match.phraseKey,
    );
    if (!hit) return null;

    // Counted against the parser's own log line to get a hit rate.
    logger.info("parse.memory_hit", { phraseKey: match.phraseKey });

    return {
      transactions: [
        {
          intent: "EXPENSE",
          amount: match.amount,
          currency,
          category: hit.categoryName,
          bucket: hit.bucket,
          note: match.phrase,
          // Nothing here was guessed, so this clears ExpenseProcessor's
          // confirmation gate deliberately: re-asking for a bucket the user
          // already chose is the behaviour this path exists to remove.
          confidence: 1,
        },
      ],
    };
  }

  private async recordExchange(
    userId: string,
    userText: string,
    output: ProcessOutput,
  ): Promise<void> {
    await this.conversationRepository.appendExchange(
      userId,
      userText,
      output.historyText ?? output.response,
      {
        intent: output.parsed?.intent,
        ...output.turnMeta,
      },
    );
  }

  private async loadCategoryHints(userId: string): Promise<CategoryHint[]> {
    const categories = await this.categoryRepository.findAllForUser(userId);
    // Same leaves-only, one-per-name rule the assistant's tool schema uses. A
    // raw map here offered the model group rows and every name twice, which is
    // where half the duplicate categories came from.
    return uniqueLeafCategories(categories, userId).map((c) => ({
      name: c.name,
      bucket: c.bucket as ParsedBucket,
    }));
  }
}
