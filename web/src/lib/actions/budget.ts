"use server";

import { trackedBalance } from "@/lib/tracked-balance";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Bucket } from "@prisma/client";
import {
  BUCKETS,
  CURRENCIES,
  localeForCurrency,
  DEFAULT_SPLIT,
  bucketBudget,
  effectiveMonthlyIncome,
  EARNED_ONLY,
  CARRY_ONLY,
  pctSpent,
  type BudgetSplit,
} from "@/lib/budget";
import {
  DEFAULT_TZ,
  isValidTimezone,
  cycleLabel,
  zonedBudgetPeriod,
  zonedPeriodDayInfo,
  zonedPreviousCycles,
} from "@/lib/time";
import { shouldPromptCarry } from "@/lib/carry";

export type BucketOverview = {
  bucket: Bucket;
  budget: number;
  spent: number;
  remaining: number;
  pct: number;
};

export async function getBudgetOverview() {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;

  // Fetch the user first so the budget window can follow their payday cycle.
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      balanceAnchor: true,
      balanceAnchorAt: true,
      monthlyIncome: true,
      currency: true,
      locale: true,
      hasOnboarded: true,
      onboardingStep: true,
      telegramId: true,
      payday: true,
      // For the carry-forward prompt: which cycle was settled, and whether the
      // account is old enough to have a previous cycle worth asking about.
      timezone: true,
      carryDecidedKey: true,
      createdAt: true,
    },
  });
  const tz = user?.timezone ?? DEFAULT_TZ;
  const ended = zonedPreviousCycles(user?.payday ?? 1, 1, tz)[0]!;
  const { start, end } = zonedBudgetPeriod(user?.payday ?? 1, tz);
  const { day, daysInPeriod, remainingDays } = zonedPeriodDayInfo(
    user?.payday ?? 1,
    tz,
  );

  const [
    config,
    grouped,
    recent,
    categoryGroups,
    incomeAgg,
    earnedAgg,
    carryAgg,
    endedGrossAgg,
    endedSpendAgg,
    priorExpense,
  ] = await Promise.all([
    prisma.budgetConfig.findUnique({ where: { userId } }),
    prisma.expense.groupBy({
      by: ["bucket"],
      _sum: { amount: true },
      where: { userId, isDeleted: false, date: { gte: start, lt: end } },
    }),
    prisma.expense.findMany({
      where: { userId, isDeleted: false, date: { gte: start, lt: end } },
      include: { category: { select: { name: true } } },
      orderBy: { date: "desc" },
      take: 8,
    }),
    prisma.expense.groupBy({
      by: ["categoryId"],
      _sum: { amount: true },
      where: { userId, isDeleted: false, date: { gte: start, lt: end } },
    }),
    prisma.income.aggregate({
      _sum: { amount: true },
      where: { userId, isDeleted: false, date: { gte: start, lt: end } },
    }),
    prisma.income.aggregate({
      _sum: { amount: true },
      where: {
        userId,
        isDeleted: false,
        date: { gte: start, lt: end },
        ...EARNED_ONLY,
      },
    }),
    prisma.income.aggregate({
      _sum: { amount: true },
      where: {
        userId,
        isDeleted: false,
        date: { gte: start, lt: end },
        ...CARRY_ONLY,
      },
    }),
    // The ended cycle, for the carry-forward prompt's suggested figure.
    // GROSS income, deliberately: the suggestion is cash the user actually
    // has, so it must not inherit the expected-salary floor that the budget
    // basis carries. Same figure the bot's cycle report offers.
    prisma.income.aggregate({
      _sum: { amount: true },
      where: {
        userId,
        isDeleted: false,
        date: { gte: ended.start, lt: ended.end },
      },
    }),
    prisma.expense.aggregate({
      _sum: { amount: true },
      _count: true,
      where: {
        userId,
        isDeleted: false,
        date: { gte: ended.start, lt: ended.end },
      },
    }),
    user?.onboardingStep === "extras"
      ? prisma.expense.findFirst({
          where: { userId, isDeleted: false },
          select: { id: true },
        })
      : null,
  ]);

  const expectedIncome = Number(user?.monthlyIncome ?? 0);
  // Gross (what landed) is what the Income card shows; earned (refunds excluded)
  // is what budgets are built on.
  const incomeThisMonth = Number(incomeAgg._sum.amount ?? 0);
  const earnedThisMonth = Number(earnedAgg._sum.amount ?? 0);
  const carriedThisMonth = Number(carryAgg._sum.amount ?? 0);
  // Budgets track earned income this month, floored at the expected salary,
  // plus anything carried in from last cycle.
  const monthlyIncome = effectiveMonthlyIncome(
    expectedIncome,
    earnedThisMonth,
    carriedThisMonth,
  );
  const currency = user?.currency ?? "INR";
  const locale = user?.locale ?? "en-IN";
  const split: BudgetSplit = config
    ? {
        needsPct: config.needsPct,
        wantsPct: config.wantsPct,
        savingsPct: config.savingsPct,
      }
    : DEFAULT_SPLIT;

  const spentByBucket = new Map<Bucket, number>();
  for (const g of grouped) {
    spentByBucket.set(g.bucket, Number(g._sum.amount ?? 0));
  }

  const buckets: BucketOverview[] = BUCKETS.map((bucket) => {
    const budget = bucketBudget(monthlyIncome, split, bucket);
    const spent = spentByBucket.get(bucket) ?? 0;
    return {
      bucket,
      budget,
      spent,
      remaining: budget - spent,
      pct: pctSpent(spent, budget),
    };
  });

  const totalSpent = buckets.reduce((sum, b) => sum + b.spent, 0);
  // What's left in hand this cycle: everything logged in minus everything out.
  const anchor =
    user?.balanceAnchor != null && user.balanceAnchorAt
      ? { amount: Number(user.balanceAnchor), at: user.balanceAnchorAt }
      : null;
  const balance = anchor
    ? await trackedBalance(userId, anchor.amount, anchor.at)
    : incomeThisMonth - totalSpent;

  // Category breakdown for the current month (named, spend desc).
  const categoryIds = categoryGroups
    .map((g) => g.categoryId)
    .filter((id): id is string => !!id);
  const categories = categoryIds.length
    ? await prisma.category.findMany({
        where: { id: { in: categoryIds } },
        select: { id: true, name: true },
      })
    : [];
  const nameById = new Map(categories.map((c) => [c.id, c.name]));
  const categoryBreakdown = categoryGroups
    .map((g) => ({
      name: g.categoryId
        ? (nameById.get(g.categoryId) ?? "Uncategorized")
        : "Uncategorized",
      value: Number(g._sum.amount ?? 0),
    }))
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value);

  const recentExpenses = recent.map((e) => ({
    id: e.id,
    amount: Number(e.amount),
    bucket: e.bucket,
    categoryName: e.category?.name ?? null,
    note: e.note,
    date: e.date,
  }));

  // Human label for the current cycle, e.g. "Jun 25 – Jul 24".
  const fmt = new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    day: "numeric",
    month: "short",
  });
  const periodLabel = `${fmt.format(start)} – ${fmt.format(new Date(end.getTime() - 86400000))}`;

  // Carry-forward prompt: the cash the ended cycle left over, if it is still
  // this user's to decide. Logged income minus spend — never the budget basis,
  // which is floored at the expected salary and would offer money that never
  // arrived. Mirrors the bot's cashLeftover so the two surfaces agree.
  const endedSpend = Number(endedSpendAgg._sum.amount ?? 0);
  const endedGross = Number(endedGrossAgg._sum.amount ?? 0);
  const endedNet = Math.round(endedGross - endedSpend);
  const carryCycleKey = shouldPromptCarry({
    carryDecidedKey: user?.carryDecidedKey ?? null,
    payday: user?.payday ?? 1,
    tz,
    userCreatedAt: user?.createdAt ?? new Date(),
    hadActivity: endedSpendAgg._count > 0 || endedGross > 0,
  });
  const carryPrompt = carryCycleKey
    ? {
        cycleKey: carryCycleKey,
        // Overspent cycles have nothing to carry, but the user may still want
        // to file cash they have in hand — so prompt with a blank amount
        // rather than a negative one.
        suggested: Math.max(0, endedNet),
        endedLabel: cycleLabel(ended.start, tz, locale),
      }
    : null;

  return {
    monthlyIncome,
    expectedIncome,
    incomeThisMonth,
    periodLabel,
    // Cycle bounds in the epoch-ms form the expense/income tables filter on.
    // `end` is exclusive, so `cycleTo` is the cycle's last day.
    cycleFrom: start.getTime(),
    cycleTo: end.getTime() - 86400000,
    day,
    daysInPeriod,
    remainingDays,
    currency,
    locale,
    split,
    buckets,
    totalSpent,
    balance,
    anchor,
    balanceTimezone: tz,
    recentExpenses,
    categoryBreakdown,
    hasOnboarded: user?.hasOnboarded ?? false,
    onboardingStep: user?.onboardingStep,
    offerFirstExpense: user?.onboardingStep === "extras" && !priorExpense,
    telegramConnected: !!user?.telegramId,
    carryPrompt,
  };
}

export async function getBudgetSettings() {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;

  const [user, config] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        monthlyIncome: true,
        payday: true,
        currency: true,
        locale: true,
        timezone: true,
        notificationDosage: true,
      },
    }),
    prisma.budgetConfig.findUnique({ where: { userId } }),
  ]);

  return {
    monthlyIncome: user?.monthlyIncome ? Number(user.monthlyIncome) : 0,
    payday: user?.payday ?? 1,
    currency: user?.currency ?? "INR",
    locale: user?.locale ?? "en-IN",
    timezone: user?.timezone ?? "Asia/Kolkata",
    needsPct: config?.needsPct ?? DEFAULT_SPLIT.needsPct,
    wantsPct: config?.wantsPct ?? DEFAULT_SPLIT.wantsPct,
    savingsPct: config?.savingsPct ?? DEFAULT_SPLIT.savingsPct,
    notificationDosage: user?.notificationDosage ?? "OFF",
  };
}

const settingsSchema = z
  .object({
    monthlyIncome: z.number().min(0).max(1_000_000_000).optional(),
    payday: z.number().int().min(1).max(28).optional(),
    currency: z
      .string()
      .refine((value) => CURRENCIES.some((c) => c.value === value))
      .optional(),
    locale: z.string().min(2).max(16).optional(),
    timezone: z
      .string()
      .min(1)
      .max(64)
      .refine(isValidTimezone, "Invalid timezone")
      .optional(),
    needsPct: z.number().int().min(0).max(100).optional(),
    wantsPct: z.number().int().min(0).max(100).optional(),
    savingsPct: z.number().int().min(0).max(100).optional(),
    notificationDosage: z
      .enum(["OFF", "GENTLE", "AGGRESSIVE", "RELENTLESS"])
      .optional(),
  })
  .refine(
    (d) => {
      const pcts = [d.needsPct, d.wantsPct, d.savingsPct];
      const provided = pcts.filter((p) => p !== undefined);
      if (provided.length === 0) return true;
      if (provided.length !== 3) return false;
      return d.needsPct! + d.wantsPct! + d.savingsPct! === 100;
    },
    {
      message:
        "The 50/30/20 split must include all three values and sum to 100",
    },
  );

export async function updateBudgetSettings(input: {
  monthlyIncome?: number;
  payday?: number;
  currency?: string;
  locale?: string;
  timezone?: string;
  needsPct?: number;
  wantsPct?: number;
  savingsPct?: number;
  notificationDosage?: "OFF" | "GENTLE" | "AGGRESSIVE" | "RELENTLESS";
}): Promise<{ success: boolean; message?: string }> {
  const session = await auth();
  if (!session?.user?.id) return { success: false, message: "Unauthorized" };

  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Invalid settings",
    };
  }
  const d = parsed.data;
  const userId = session.user.id;

  const userData: {
    monthlyIncome?: number;
    payday?: number;
    currency?: string;
    locale?: string;
    timezone?: string;
    notificationDosage?: "OFF" | "GENTLE" | "AGGRESSIVE" | "RELENTLESS";
  } = {};
  if (d.monthlyIncome !== undefined) userData.monthlyIncome = d.monthlyIncome;
  if (d.payday !== undefined) userData.payday = d.payday;
  if (d.currency !== undefined) userData.currency = d.currency;
  if (d.currency !== undefined) userData.locale = localeForCurrency(d.currency);
  if (d.timezone !== undefined) userData.timezone = d.timezone;
  if (d.notificationDosage !== undefined)
    userData.notificationDosage = d.notificationDosage;

  if (Object.keys(userData).length > 0) {
    await prisma.user.update({ where: { id: userId }, data: userData });
  }

  if (d.needsPct !== undefined) {
    await prisma.budgetConfig.upsert({
      where: { userId },
      create: {
        userId,
        needsPct: d.needsPct,
        wantsPct: d.wantsPct!,
        savingsPct: d.savingsPct!,
      },
      update: {
        needsPct: d.needsPct,
        wantsPct: d.wantsPct!,
        savingsPct: d.savingsPct!,
      },
    });
  }

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/account");
  return { success: true };
}
