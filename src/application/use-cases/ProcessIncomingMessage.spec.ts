import { describe, it, expect, vi, beforeEach } from "vitest";
import { ProcessIncomingMessageUseCase } from "./ProcessIncomingMessage";

const onboardedUser = {
  id: "u1",
  telegramId: "123",
  name: "Sam",
  hasOnboarded: true,
  monthlyIncome: 50000,
};

const newUser = {
  id: "u1",
  telegramId: "123",
  name: "Sam",
  hasOnboarded: false,
  monthlyIncome: null,
};

describe("ProcessIncomingMessage (budget flow)", () => {
  let useCase: ProcessIncomingMessageUseCase;
  let userRepository: any;
  let expenseRepository: any;
  let categoryRepository: any;
  let budgetConfigRepository: any;
  let parseLogRepository: any;
  let incomeRepository: any;
  let incomeCategoryRepository: any;
  let recurringRuleRepository: any;
  let boxRepository: any;
  let conversationRepository: any;
  let aiParser: any;
  let messageService: any;
  let queryAgent: any;

  beforeEach(() => {
    vi.clearAllMocks();

    userRepository = {
      findByTelegramId: vi.fn().mockResolvedValue(onboardedUser),
      create: vi.fn().mockResolvedValue(newUser),
      update: vi.fn().mockResolvedValue(onboardedUser),
      linkTelegramByToken: vi.fn().mockResolvedValue(null),
    };
    expenseRepository = {
      create: vi.fn().mockResolvedValue({ id: "e1", categoryId: "c1" }),
      findById: vi.fn(),
      findLastByUserId: vi.fn().mockResolvedValue(null),
      findByConfirmationMessageId: vi.fn().mockResolvedValue(null),
      updateConfirmationMessageId: vi.fn().mockResolvedValue(undefined),
      sumByBucketForMonth: vi.fn().mockResolvedValue(220),
      sumByCategoryForMonth: vi.fn().mockResolvedValue(220),
      topCategoriesForMonth: vi.fn().mockResolvedValue([]),
      softDelete: vi.fn().mockResolvedValue(undefined),
    };
    categoryRepository = {
      findAllForUser: vi.fn().mockResolvedValue([]),
      cloneGroupsForUser: vi.fn().mockResolvedValue(5),
      findByNameForUser: vi.fn().mockResolvedValue(null),
      findById: vi
        .fn()
        .mockResolvedValue({ id: "c1", name: "Food", bucket: "WANTS" }),
      create: vi
        .fn()
        .mockResolvedValue({ id: "c1", name: "Food", bucket: "WANTS" }),
    };
    budgetConfigRepository = {
      create: vi.fn().mockResolvedValue({}),
      findByUserId: vi
        .fn()
        .mockResolvedValue({ needsPct: 50, wantsPct: 30, savingsPct: 20 }),
    };
    parseLogRepository = {
      create: vi.fn().mockResolvedValue({ id: "plog1" }),
      findById: vi.fn().mockResolvedValue(null),
    };
    incomeCategoryRepository = {
      findAllForUser: vi.fn().mockResolvedValue([
        { id: "salary", name: "Salary", countsAsEarnings: true },
        { id: "other", name: "Other Income", countsAsEarnings: true },
      ]),
    };
    incomeRepository = {
      create: vi.fn().mockResolvedValue({ id: "inc1" }),
      sumForMonth: vi.fn().mockResolvedValue(0),
      sumEarnedForMonth: vi.fn().mockResolvedValue(0),
      sumCarryForMonth: vi.fn().mockResolvedValue(0),
      findLastByUserId: vi.fn().mockResolvedValue(null),
      findByConfirmationMessageId: vi.fn().mockResolvedValue(null),
      updateConfirmationMessageId: vi.fn().mockResolvedValue(undefined),
      softDelete: vi.fn().mockResolvedValue(undefined),
    };
    recurringRuleRepository = {
      create: vi.fn().mockResolvedValue({ id: "rr1" }),
      findByUserId: vi.fn().mockResolvedValue([]),
      findById: vi.fn().mockResolvedValue(null),
      findActiveUnpostedForMonth: vi.fn().mockResolvedValue([]),
      markPosted: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    boxRepository = {
      findByCategoryId: vi.fn().mockResolvedValue(null),
      findByNameForUser: vi.fn().mockResolvedValue(null),
      listWithBalances: vi.fn().mockResolvedValue([]),
    };
    conversationRepository = {
      getRecent: vi.fn().mockResolvedValue([]),
      appendExchange: vi.fn().mockResolvedValue(undefined),
    };
    aiParser = { parseText: vi.fn() };
    messageService = {
      sendMessage: vi.fn().mockResolvedValue("msg-id-123"),
      sendInteractiveMessage: vi.fn().mockResolvedValue("msg-id-456"),
      editInteractiveMessage: vi.fn().mockResolvedValue(undefined),
      sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
    };
    queryAgent = { answer: vi.fn().mockResolvedValue("agent answer") };

    useCase = new ProcessIncomingMessageUseCase(
      aiParser,
      userRepository,
      expenseRepository,
      categoryRepository,
      budgetConfigRepository,
      parseLogRepository,
      incomeRepository,
      incomeCategoryRepository,
      recurringRuleRepository,
      boxRepository,
      conversationRepository,
      messageService,
      queryAgent,
      async (fn: any) => fn({}),
      "https://blipko.lol",
    );
  });

  it("keeps USD in the parser and status, and refuses a different currency", async () => {
    userRepository.findByTelegramId.mockResolvedValue({
      ...onboardedUser,
      currency: "USD",
      locale: "en-US",
    });
    const run = (textMessage: string) =>
      useCase.execute({ platformUserId: "123", textMessage } as any);
    expect((await run("coffee £3.50")).response).toContain("account uses USD");
    expect(aiParser.parseText).not.toHaveBeenCalled();
    aiParser.parseText.mockResolvedValue({
      transactions: [{ intent: "STATUS", confidence: 1 }],
    });
    const result = await run("budget left?");
    expect(aiParser.parseText.mock.calls[0][1].currency).toBe("USD");
    expect(result.response).toContain("$50,000");
    expect(result.response).not.toContain("₹");
  });

  // Without the income list in the prompt the model cannot tell a refund from a
  // salary, and every return lands on the earnings side by default.
  it("passes the income categories to the parser", async () => {
    aiParser.parseText.mockResolvedValue({
      transactions: [{ intent: "UNKNOWN", confidence: 0.9 }],
    });

    await useCase.execute({
      platformUserId: "123",
      textMessage: "1500 from nadha returned",
    } as any);

    const ctx = aiParser.parseText.mock.calls[0]![1];
    expect(ctx.incomeCategories).toEqual(["Salary", "Other Income"]);
  });

  describe("assistant lane", () => {
    function withAssistant(agent: any) {
      return new ProcessIncomingMessageUseCase(
        aiParser,
        userRepository,
        expenseRepository,
        categoryRepository,
        budgetConfigRepository,
        parseLogRepository,
        incomeRepository,
        incomeCategoryRepository,
        recurringRuleRepository,
        boxRepository,
        conversationRepository,
        messageService,
        queryAgent,
        async (fn: any) => fn({}),
        "https://blipko.lol",
        agent,
      );
    }

    const assistantAnswer = {
      text: "You spent ₹1,200 on Food.",
      toolCalls: [],
      model: "gpt-6-luna",
      provider: "openai",
      latencyMs: 10,
      inputTokens: 1,
      outputTokens: 1,
      ungroundedAmounts: [],
    };

    it("puts the parser in log-or-escalate mode only when the lane is on", async () => {
      aiParser.parseText.mockResolvedValue({
        transactions: [{ intent: "ESCALATE", confidence: 0.9 }],
      });

      await withAssistant({
        answer: vi.fn().mockResolvedValue(assistantAnswer),
      }).execute({ platformUserId: "123", textMessage: "how much on food?" });
      expect(aiParser.parseText.mock.calls[0]![1].assistantMode).toBe(true);

      aiParser.parseText.mockClear();
      aiParser.parseText.mockResolvedValue({
        transactions: [{ intent: "UNKNOWN", confidence: 0.9 }],
      });
      await useCase.execute({ platformUserId: "123", textMessage: "hi" });
      expect(aiParser.parseText.mock.calls[0]![1].assistantMode).toBe(false);
    });

    it("routes ESCALATE to the assistant", async () => {
      const agent = { answer: vi.fn().mockResolvedValue(assistantAnswer) };
      aiParser.parseText.mockResolvedValue({
        transactions: [{ intent: "ESCALATE", confidence: 0.9 }],
      });

      const out = await withAssistant(agent).execute({
        platformUserId: "123",
        textMessage: "am I spending more than last month?",
      });

      expect(agent.answer).toHaveBeenCalled();
      expect(out.response).toBe(assistantAnswer.text);
    });

    it("records the assistant's model and latency on the turn", async () => {
      aiParser.parseText.mockResolvedValue({
        transactions: [{ intent: "ESCALATE", confidence: 0.9 }],
      });
      await withAssistant({
        answer: vi.fn().mockResolvedValue(assistantAnswer),
      }).execute({ platformUserId: "123", textMessage: "q" });

      expect(
        conversationRepository.appendExchange.mock.calls[0]![3],
      ).toMatchObject({
        provider: "openai",
        model: "gpt-6-luna",
      });
    });

    it("still logs a clear spend on the fast path, without the assistant", async () => {
      const agent = { answer: vi.fn() };
      aiParser.parseText.mockResolvedValue({
        transactions: [
          {
            intent: "EXPENSE",
            amount: 220,
            category: "Food",
            bucket: "WANTS",
            confidence: 0.9,
          },
        ],
      });

      await withAssistant(agent).execute({
        platformUserId: "123",
        textMessage: "lunch 220",
      });

      expect(agent.answer).not.toHaveBeenCalled();
      expect(expenseRepository.create).toHaveBeenCalled();
    });
  });

  it("hands a brand-new unlinked user off to the dashboard (no row created)", async () => {
    userRepository.findByTelegramId.mockResolvedValue(null);

    await useCase.execute({ platformUserId: "123", textMessage: "hi" });

    // No account is created and no in-chat onboarding runs.
    expect(userRepository.create).not.toHaveBeenCalled();
    expect(aiParser.parseText).not.toHaveBeenCalled();
    const [, body, rows] = messageService.sendInteractiveMessage.mock.calls[0];
    expect(body).toContain("Welcome to Blipko");
    expect(rows[0][0].url).toBe("https://blipko.lol");
  });

  it("records a confident expense and shows remaining bucket budget", async () => {
    categoryRepository.findByNameForUser.mockResolvedValue({
      id: "c1",
      name: "Food",
      bucket: "WANTS",
    });
    aiParser.parseText.mockResolvedValue({
      transactions: [
        {
          intent: "EXPENSE",
          amount: 220,
          category: "Food",
          bucket: "WANTS",
          note: "lunch",
          confidence: 0.9,
        },
      ],
    });

    await useCase.execute({ platformUserId: "123", textMessage: "lunch 220" });

    expect(expenseRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u1",
        amount: 220,
        bucket: "WANTS",
        categoryId: "c1",
      }),
    );
    const body = messageService.sendInteractiveMessage.mock.calls[0][1];
    expect(body).toContain("Wants · Food");
    expect(body).toContain("Food:"); // per-category line
    expect(body).toContain("Wants:"); // per-bucket line
    expect(body).toContain("left of");
    expect(body).toContain("14,780"); // 15000 - 220
    expect(body).toContain("15,000");
    expect(expenseRepository.updateConfirmationMessageId).toHaveBeenCalledWith(
      "e1",
      "msg-id-456",
    );
  });

  it("asks for a bucket on a low-confidence parse instead of saving", async () => {
    aiParser.parseText.mockResolvedValue({
      transactions: [{ intent: "EXPENSE", amount: 1500, confidence: 0.4 }],
    });

    await useCase.execute({ platformUserId: "123", textMessage: "paid 1500" });

    expect(parseLogRepository.create).toHaveBeenCalled();
    expect(expenseRepository.create).not.toHaveBeenCalled();
    const [, body, rows] = messageService.sendInteractiveMessage.mock.calls[0];
    expect(body).toContain("which bucket");
    expect(rows.flat().map((b: any) => b.id)).toEqual([
      "bkt:plog1:NEEDS",
      "bkt:plog1:WANTS",
      "bkt:plog1:SAVINGS",
    ]);
  });

  it("records the expense after the user confirms the bucket via button", async () => {
    parseLogRepository.findById.mockResolvedValue({
      id: "plog1",
      userId: "u1",
      rawText: "paid 1500",
      parsed: {
        intent: "EXPENSE",
        amount: 1500,
        note: "paid",
        confidence: 0.4,
      },
    });
    expenseRepository.sumByBucketForMonth.mockResolvedValue(1500);

    await useCase.execute({
      platformUserId: "123",
      textMessage: "bkt:plog1:WANTS",
    });

    expect(parseLogRepository.findById).toHaveBeenCalledWith("plog1");
    expect(aiParser.parseText).not.toHaveBeenCalled();
    expect(expenseRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 1500,
        bucket: "WANTS",
        parseLogId: "plog1",
      }),
    );
    const body = messageService.sendInteractiveMessage.mock.calls[0][1];
    expect(body).toContain("Wants:");
    expect(body).toContain("left of");
    expect(body).toContain("13,500"); // 15000 - 1500
  });

  it("handles the plain 'status' command before AI parsing", async () => {
    await useCase.execute({ platformUserId: "123", textMessage: "status" });

    expect(aiParser.parseText).not.toHaveBeenCalled();
    expect(expenseRepository.create).not.toHaveBeenCalled();
    expect(messageService.sendMessage.mock.calls[0][0].body).toContain(
      "This cycle — Day",
    );
  });

  it("records pre-parse turns so slash commands aren't missing from history", async () => {
    await useCase.execute({ platformUserId: "123", textMessage: "status" });

    // Previously only post-parse turns were saved, so the model read a
    // transcript with every /status and button press silently missing.
    expect(conversationRepository.appendExchange).toHaveBeenCalledTimes(1);
    const [userId, userText, modelText] =
      conversationRepository.appendExchange.mock.calls[0];
    expect(userId).toBe("u1");
    expect(userText).toBe("status");
    // A marker, not the rendered reply: the full /status text is a money dump
    // (income + per-bucket totals) that would otherwise be replayed into the
    // parser's prompt — and to its provider — on every later message.
    expect(modelText).toBe("[showed budget status]");
    expect(modelText).not.toContain("Income:");
  });

  it("tags the recorded turn with the intent it resolved to", async () => {
    aiParser.parseText.mockResolvedValue({
      transactions: [
        {
          intent: "EXPENSE",
          amount: 220,
          category: "Food",
          bucket: "WANTS",
          confidence: 0.9,
        },
      ],
    });
    await useCase.execute({ platformUserId: "123", textMessage: "lunch 220" });

    const meta = conversationRepository.appendExchange.mock.calls[0][3];
    expect(meta).toMatchObject({ intent: "EXPENSE" });
  });

  it("applies the link token even when a Telegram user already exists (merge)", async () => {
    // Bug regression: previously ensureUserExists returned the existing Telegram
    // user and skipped the token, leaving two split rows.
    userRepository.findByTelegramId.mockResolvedValue(onboardedUser);
    userRepository.linkTelegramByToken.mockResolvedValue({
      ...onboardedUser,
      email: "g@example.com",
    });

    const res = await useCase.execute({
      platformUserId: "123",
      textMessage: "/start tok_abc",
    });

    expect(userRepository.linkTelegramByToken).toHaveBeenCalledWith(
      "tok_abc",
      "123",
    );
    expect(res.response).toContain("Account linked");
    expect(aiParser.parseText).not.toHaveBeenCalled();
  });

  it("handles the plain 'report' command before AI parsing", async () => {
    await useCase.execute({ platformUserId: "123", textMessage: "report" });

    expect(aiParser.parseText).not.toHaveBeenCalled();
    expect(messageService.sendMessage.mock.calls[0][0].body).toContain(
      "summary",
    );
  });

  it("asks to confirm before undoing on the plain 'undo' command", async () => {
    expenseRepository.findLastByUserId.mockResolvedValue({
      id: "e1",
      amount: 220,
      bucket: "WANTS",
      categoryId: "c1",
      note: "lunch",
      batchId: null,
    });

    await useCase.execute({ platformUserId: "123", textMessage: "undo" });

    expect(aiParser.parseText).not.toHaveBeenCalled();
    // Confirms first — no immediate delete.
    expect(expenseRepository.softDelete).not.toHaveBeenCalled();
    const [, body, rows] = messageService.sendInteractiveMessage.mock.calls[0];
    expect(body).toContain("Undo this?");
    expect(rows[0][0].id).toBe("txn:del:e:e1:y");
  });

  it("records income and replies with the refreshed budget", async () => {
    incomeRepository.sumForMonth.mockResolvedValue(55000);
    incomeRepository.sumEarnedForMonth.mockResolvedValue(55000);
    aiParser.parseText.mockResolvedValue({
      transactions: [
        { intent: "INCOME", amount: 5000, note: "freelance", confidence: 0.9 },
      ],
    });

    await useCase.execute({
      platformUserId: "123",
      textMessage: "got freelance 5000",
    });

    expect(incomeRepository.create).toHaveBeenCalledWith(
      // The categories loaded for the prompt are the same rows IncomeProcessor
      // resolves against — no category named, so it lands on the fallback.
      expect.objectContaining({
        amount: 5000,
        userId: "u1",
        categoryId: "other",
      }),
    );
    expect(messageService.sendInteractiveMessage.mock.calls[0][1]).toContain(
      "Income this cycle: ₹55,000",
    );
  });

  it("routes a multi-transaction message to the batch path", async () => {
    aiParser.parseText.mockResolvedValue({
      transactions: [
        { intent: "EXPENSE", amount: 30, bucket: "WANTS", confidence: 0.9 },
        { intent: "EXPENSE", amount: 80, bucket: "NEEDS", confidence: 0.9 },
      ],
    });

    await useCase.execute({
      platformUserId: "123",
      textMessage: "chai 30, auto 80",
    });

    // Both recorded under one message; one summary sent.
    expect(expenseRepository.create).toHaveBeenCalledTimes(2);
    const batchIds = expenseRepository.create.mock.calls.map(
      (c: any[]) => c[0].batchId,
    );
    expect(batchIds[0]).toBeTruthy();
    expect(batchIds[0]).toBe(batchIds[1]);
  });

  it("falls back to a friendly reply for non-financial messages", async () => {
    aiParser.parseText.mockResolvedValue({
      transactions: [
        {
          intent: "UNKNOWN",
          confidence: 0.9,
          conversational_response: 'Hi! Text me a spend like "chai 30".',
        },
      ],
    });

    await useCase.execute({ platformUserId: "123", textMessage: "hello" });

    expect(expenseRepository.create).not.toHaveBeenCalled();
    expect(messageService.sendMessage.mock.calls[0][0].body).toContain(
      "Text me a spend",
    );
  });

  // A phrase the user has already corrected once is answered from
  // CategoryMemory. The assertion that matters in every case below is whether
  // aiParser.parseText was called at all — that call is the cost this path
  // exists to remove, and the cases it must NOT skip are the ones that would
  // silently log the wrong thing.
  it("records a clarity-score tap before any AI parsing", async () => {
    const clarityScoreRepository = {
      record: vi.fn().mockResolvedValue(undefined),
    };
    const withClarity = new ProcessIncomingMessageUseCase(
      aiParser,
      userRepository,
      expenseRepository,
      categoryRepository,
      budgetConfigRepository,
      parseLogRepository,
      incomeRepository,
      incomeCategoryRepository,
      recurringRuleRepository,
      boxRepository,
      conversationRepository,
      messageService,
      queryAgent,
      async (fn: any) => fn({}),
      "https://blipko.lol",
      null,
      null,
      null,
      clarityScoreRepository,
    );

    const out = await withClarity.execute({
      platformUserId: "123",
      textMessage: "clr:2026-05-01:4",
      callbackQueryId: "cq1",
    });

    expect(clarityScoreRepository.record).toHaveBeenCalledWith(
      "u1",
      "2026-05-01",
      4,
    );
    expect(aiParser.parseText).not.toHaveBeenCalled();
    expect(out.toast).toBe("Thanks — noted 🙏");
  });

  it("saves a stated balance before any AI parsing", async () => {
    userRepository.update = vi.fn().mockResolvedValue({});
    const pendingActionRepository = {
      create: vi.fn(),
      findLiveForUser: vi.fn(),
      findLiveByKindForUser: vi.fn().mockResolvedValue(null),
      consume: vi.fn(),
    };
    const withPending = new ProcessIncomingMessageUseCase(
      aiParser,
      userRepository,
      expenseRepository,
      categoryRepository,
      budgetConfigRepository,
      parseLogRepository,
      incomeRepository,
      incomeCategoryRepository,
      recurringRuleRepository,
      boxRepository,
      conversationRepository,
      messageService,
      queryAgent,
      async (fn: any) => fn({}),
      "https://blipko.lol",
      null,
      pendingActionRepository,
    );

    await withPending.execute({
      platformUserId: "123",
      textMessage: "balance 12,400",
    });

    expect(userRepository.update).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ balanceAnchor: 12400 }),
    );
    expect(aiParser.parseText).not.toHaveBeenCalled();
  });

  describe("remembered phrases", () => {
    let categoryMemoryRepository: any;
    let memoUseCase: ProcessIncomingMessageUseCase;

    beforeEach(() => {
      categoryMemoryRepository = {
        findForPhrase: vi.fn().mockResolvedValue(null),
        remember: vi.fn().mockResolvedValue(undefined),
      };
      memoUseCase = new ProcessIncomingMessageUseCase(
        aiParser,
        userRepository,
        expenseRepository,
        categoryRepository,
        budgetConfigRepository,
        parseLogRepository,
        incomeRepository,
        incomeCategoryRepository,
        recurringRuleRepository,
        boxRepository,
        conversationRepository,
        messageService,
        queryAgent,
        async (fn: any) => fn({}),
        "https://blipko.lol",
        null,
        null,
        categoryMemoryRepository,
      );
    });

    it("records the expense without calling the parser", async () => {
      categoryMemoryRepository.findForPhrase.mockResolvedValue({
        categoryId: "c1",
        categoryName: "Food",
        bucket: "WANTS",
      });
      categoryRepository.findByNameForUser.mockResolvedValue({
        id: "c1",
        name: "Food",
        bucket: "WANTS",
      });

      await memoUseCase.execute({
        platformUserId: "123",
        textMessage: "chai 30",
      });

      expect(aiParser.parseText).not.toHaveBeenCalled();
      expect(categoryMemoryRepository.findForPhrase).toHaveBeenCalledWith(
        "u1",
        "chai",
      );
      expect(expenseRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "u1",
          amount: 30,
          bucket: "WANTS",
          categoryId: "c1",
        }),
      );
    });

    // A remembered category is one the user picked by hand, so re-asking which
    // bucket it belongs to is exactly the friction this removes.
    it("does not ask for a bucket on a remembered phrase", async () => {
      categoryMemoryRepository.findForPhrase.mockResolvedValue({
        categoryId: "c1",
        categoryName: "Food",
        bucket: "WANTS",
      });
      categoryRepository.findByNameForUser.mockResolvedValue({
        id: "c1",
        name: "Food",
        bucket: "WANTS",
      });

      await memoUseCase.execute({
        platformUserId: "123",
        textMessage: "chai 30",
      });

      expect(parseLogRepository.create).not.toHaveBeenCalled();
    });

    it("parses normally when the phrase was never taught", async () => {
      aiParser.parseText.mockResolvedValue({
        transactions: [
          {
            intent: "EXPENSE",
            amount: 30,
            category: "Food",
            bucket: "WANTS",
            note: "chai",
            confidence: 0.9,
          },
        ],
      });

      await memoUseCase.execute({
        platformUserId: "123",
        textMessage: "chai 30",
      });

      expect(aiParser.parseText).toHaveBeenCalledTimes(1);
    });

    // A bare number is the carry flow's shape, not a spend.
    it("never fires on a bare number", async () => {
      aiParser.parseText.mockResolvedValue({
        transactions: [{ intent: "UNKNOWN", confidence: 0 }],
      });

      await memoUseCase.execute({ platformUserId: "123", textMessage: "500" });

      expect(categoryMemoryRepository.findForPhrase).not.toHaveBeenCalled();
    });

    // Collapsing this into one expense would drop the second transaction
    // entirely, and the user would never see that it went missing.
    it("sends a multi-transaction message to the parser", async () => {
      aiParser.parseText.mockResolvedValue({
        transactions: [
          { intent: "EXPENSE", amount: 30, confidence: 0.9 },
          { intent: "EXPENSE", amount: 80, confidence: 0.9 },
        ],
      });

      await memoUseCase.execute({
        platformUserId: "123",
        textMessage: "chai 30, auto 80",
      });

      expect(categoryMemoryRepository.findForPhrase).not.toHaveBeenCalled();
      expect(aiParser.parseText).toHaveBeenCalledTimes(1);
    });
  });
});
