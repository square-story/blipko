import { Prisma } from "@prisma/client";

// Preserve IDs (including references inside pending actions) and both records
// when the dashboard already has a category or savings box of the same name.
function availableName(name: string, taken: Set<string>): string {
  let candidate = name;
  for (let n = 1; taken.has(candidate.toLowerCase()); n++) {
    const suffix = n === 1 ? " (Telegram)" : ` (Telegram ${n})`;
    candidate = name.slice(0, 50 - suffix.length) + suffix;
  }
  taken.add(candidate.toLowerCase());
  return candidate;
}

// Only a legacy chat-only identity may be absorbed. A different signed-in
// account must be unlinked explicitly, even if its email happens to be null.
export async function mergeTelegramUser(
  tx: Prisma.TransactionClient,
  botUserId: string,
  webUserId: string,
  telegramId: string,
): Promise<boolean> {
  if (botUserId === webUserId) return true;
  const botUser = await tx.user.findUnique({
    where: { id: botUserId },
    include: {
      _count: { select: { accounts: true, sessions: true } },
      telegramLinkToken: { select: { id: true } },
    },
  });
  const webUser = await tx.user.findUnique({ where: { id: webUserId } });
  if (
    !botUser ||
    !webUser ||
    botUser.telegramId !== telegramId ||
    botUser.email ||
    botUser.emailVerified ||
    botUser._count.accounts ||
    botUser._count.sessions ||
    botUser.telegramLinkToken ||
    webUser.telegramId ||
    botUser.currency !== webUser.currency
  )
    return false;

  const where = { userId: botUserId };
  const data = { userId: webUserId };
  // The same name may have different semantics (e.g. refund vs earnings).
  // Moving the original rows keeps parent, category and box links intact.
  const namedRows = {
    where: { userId: { in: [botUserId, webUserId] } },
    select: { id: true, userId: true, name: true } as const,
  };
  async function moveNamed(
    rows: { id: string; userId: string | null; name: string }[],
    move: (args: {
      where: { userId: string; id?: string };
      data: { userId: string; name?: string };
    }) => Promise<unknown>,
  ) {
    const taken = new Set(
      rows
        .filter((r) => r.userId === webUserId)
        .map((r) => r.name.toLowerCase()),
    );
    for (const row of rows.filter((r) => r.userId === botUserId)) {
      const name = availableName(row.name, taken);
      if (name !== row.name)
        await move({
          where: { ...where, id: row.id },
          data: { ...data, name },
        });
    }
    await move({ where, data });
  }
  await moveNamed(await tx.category.findMany(namedRows), (args) =>
    tx.category.updateMany(args),
  );
  await moveNamed(await tx.incomeCategory.findMany(namedRows), (args) =>
    tx.incomeCategory.updateMany(args),
  );
  await moveNamed(await tx.box.findMany(namedRows), (args) =>
    tx.box.updateMany(args),
  );

  await tx.expense.updateMany({ where, data });
  await tx.income.updateMany({ where, data });
  await tx.boxEntry.updateMany({ where, data });
  await tx.importReceipt.updateMany({ where, data });
  await tx.recurringRule.updateMany({ where, data });
  await tx.parseLog.updateMany({ where, data });
  await tx.conversationMessage.updateMany({ where, data });
  // A pending proposal can refer to a box or category by its old name.
  // Keep its history but require a fresh confirmation after the merge.
  await tx.pendingAction.updateMany({
    where: { ...where, consumedAt: null, expiresAt: { gt: new Date() } },
    data: { expiresAt: new Date() },
  });
  await tx.pendingAction.updateMany({ where, data });
  await tx.processedMessage.updateMany({ where, data });

  // These three tables have one value per key. Keep the dashboard's value
  // on overlap. Move all other rows before deleting the old identity.
  const webRated = await tx.clarityScore.findMany({
    where: data,
    select: { cycleKey: true },
  });
  if (webRated.length)
    await tx.clarityScore.deleteMany({
      where: { ...where, cycleKey: { in: webRated.map((r) => r.cycleKey) } },
    });
  await tx.clarityScore.updateMany({ where, data });
  const learned = await tx.categoryMemory.findMany({
    where: data,
    select: { phraseKey: true },
  });
  if (learned.length)
    await tx.categoryMemory.deleteMany({
      where: { ...where, phraseKey: { in: learned.map((r) => r.phraseKey) } },
    });
  await tx.categoryMemory.updateMany({ where, data });
  await tx.$executeRaw`DELETE FROM "BudgetNudge" old USING "BudgetNudge" current
    WHERE old."userId" = ${botUserId} AND current."userId" = ${webUserId}
    AND (old.bucket, old.kind, old."periodKey") = (current.bucket, current.kind, current."periodKey")`;
  await tx.budgetNudge.updateMany({ where, data });

  // Keep a configured dashboard budget; otherwise adopt the legacy profile.
  const keepWeb = webUser.hasOnboarded || webUser.onboardingStep === "extras";
  if (!keepWeb && (await tx.budgetConfig.findUnique({ where }))) {
    await tx.budgetConfig.deleteMany({ where: data });
    await tx.budgetConfig.update({ where, data });
  } else if (keepWeb && !(await tx.budgetConfig.findUnique({ where: data }))) {
    await tx.budgetConfig.updateMany({ where, data });
  }

  await tx.user.update({
    where: { id: botUserId },
    data: { telegramId: null },
  });
  await tx.user.update({
    where: { id: webUserId },
    data: {
      telegramId,
      ...(!keepWeb && {
        monthlyIncome: botUser.monthlyIncome,
        currency: botUser.currency,
        locale: botUser.locale,
        timezone: botUser.timezone,
        payday: botUser.payday,
        hasOnboarded: botUser.hasOnboarded,
      }),
      ...(botUser.balanceAnchorAt &&
        (!webUser.balanceAnchorAt ||
          botUser.balanceAnchorAt > webUser.balanceAnchorAt) && {
          balanceAnchor: botUser.balanceAnchor,
          balanceAnchorAt: botUser.balanceAnchorAt,
        }),
    },
  });
  await tx.user.delete({ where: { id: botUserId } });
  return true;
}
