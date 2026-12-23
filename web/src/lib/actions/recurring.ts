"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { revalidatePath } from "next/cache";
import { Bucket, RecurringKind } from "@prisma/client";
import {
  recurringRuleSchema,
  type RecurringRuleInput,
} from "@/lib/validations/recurring";

export type RecurringRuleView = {
  id: string;
  kind: RecurringKind;
  amount: number;
  dayOfMonth: number;
  frequency: string;
  dayOfWeek: number | null;
  monthOfYear: number | null;
  isMonthEnd: boolean;
  bucket: Bucket | null;
  categoryId: string | null;
  categoryName: string | null;
  incomeCategoryId: string | null;
  incomeCategoryName: string | null;
  boxId: string | null;
  boxName: string | null;
  note: string | null;
};

export async function getRecurringRules(): Promise<RecurringRuleView[]> {
  const session = await auth();
  if (!session?.user?.id) return [];

  const rules = await prisma.recurringRule.findMany({
    where: { userId: session.user.id, isActive: true },
    include: {
      category: { select: { name: true } },
      incomeCategory: { select: { name: true } },
      box: { select: { name: true } },
    },
    orderBy: [{ kind: "asc" }, { dayOfMonth: "asc" }],
  });

  return rules.map((r) => ({
    id: r.id,
    kind: r.kind,
    amount: Number(r.amount),
    dayOfMonth: r.dayOfMonth,
    frequency: r.frequency,
    dayOfWeek: r.dayOfWeek,
    monthOfYear: r.monthOfYear,
    isMonthEnd: r.isMonthEnd,
    bucket: r.bucket,
    categoryId: r.categoryId,
    categoryName: r.category?.name ?? null,
    incomeCategoryId: r.incomeCategoryId,
    incomeCategoryName: r.incomeCategory?.name ?? null,
    boxId: r.boxId,
    boxName: r.box?.name ?? null,
    note: r.note,
  }));
}

export async function createRecurringRule(
  input: RecurringRuleInput,
): Promise<{ success: boolean; error?: string }> {
  const session = await auth();
  if (!session?.user?.id) return { success: false, error: "Unauthorized" };
  const userId = session.user.id;

  const parsed = recurringRuleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }
  const data = parsed.data;

  let bucket: Bucket | null = null;
  let categoryId: string | null = null;
  let incomeCategoryId: string | null = null;
  let boxId: string | null = null;

  if (data.kind === "EXPENSE") {
    bucket = (data.bucket as Bucket | undefined) ?? "NEEDS";
    if (data.categoryId) {
      // OR, not a bare ownership check: a rule set up over Telegram can carry a
      // system category id (userId null). A strict check missed it, left
      // categoryId null, and pressing Save silently dropped the rule's category.
      // Same reason the income branch below does it.
      const existing = await prisma.category.findFirst({
        where: {
          id: data.categoryId,
          OR: [{ userId: null }, { userId }],
        },
      });
      if (existing) {
        categoryId = existing.id;
        bucket = existing.bucket;
      }
    }
  } else if (data.kind === "INCOME") {
    // Its own taxonomy, and no bucket. findFirst + OR because every system
    // row has a null userId, which an ownership check would reject.
    if (data.incomeCategoryId) {
      const existing = await prisma.incomeCategory.findFirst({
        where: {
          id: data.incomeCategoryId,
          OR: [{ userId: null }, { userId }],
        },
        select: { id: true },
      });
      if (existing) incomeCategoryId = existing.id;
    }
  } else if (data.kind === "BOX") {
    if (!data.boxId) return { success: false, error: "Pick a box" };
    const box = await prisma.box.findFirst({
      where: { id: data.boxId, userId, isArchived: false },
    });
    if (!box) return { success: false, error: "Box not found" };
    boxId = box.id;
  }

  await prisma.recurringRule.create({
    data: {
      userId,
      kind: data.kind,
      amount: data.amount,
      dayOfMonth: data.dayOfMonth,
      frequency: data.frequency ?? "MONTHLY",
      dayOfWeek: data.frequency === "WEEKLY" ? data.dayOfWeek : null,
      monthOfYear: data.frequency === "YEARLY" ? data.monthOfYear : null,
      isMonthEnd: data.frequency !== "WEEKLY" && (data.isMonthEnd ?? false),
      bucket,
      categoryId,
      incomeCategoryId,
      boxId,
      note: data.note ?? null,
    },
  });

  revalidatePath("/dashboard/recurring");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function deleteRecurringRule(
  id: string,
): Promise<{ success: boolean }> {
  const session = await auth();
  if (!session?.user?.id) return { success: false };

  await prisma.recurringRule.deleteMany({
    where: { id, userId: session.user.id },
  });
  revalidatePath("/dashboard/recurring");
  return { success: true };
}

export async function updateRecurringRule(
  id: string,
  input: RecurringRuleInput,
): Promise<{ success: boolean; error?: string }> {
  const session = await auth();
  if (!session?.user?.id) return { success: false, error: "Unauthorized" };
  const userId = session.user.id;

  const parsed = recurringRuleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }
  const data = parsed.data;

  let bucket: Bucket | null = null;
  let categoryId: string | null = null;
  let incomeCategoryId: string | null = null;
  let boxId: string | null = null;

  if (data.kind === "EXPENSE") {
    bucket = (data.bucket as Bucket | undefined) ?? "NEEDS";
    if (data.categoryId) {
      // OR, not a bare ownership check: a rule set up over Telegram can carry a
      // system category id (userId null). A strict check missed it, left
      // categoryId null, and pressing Save silently dropped the rule's category.
      // Same reason the income branch below does it.
      const existing = await prisma.category.findFirst({
        where: {
          id: data.categoryId,
          OR: [{ userId: null }, { userId }],
        },
      });
      if (existing) {
        categoryId = existing.id;
        bucket = existing.bucket;
      }
    }
  } else if (data.kind === "INCOME") {
    // Its own taxonomy, and no bucket. findFirst + OR because every system
    // row has a null userId, which an ownership check would reject.
    if (data.incomeCategoryId) {
      const existing = await prisma.incomeCategory.findFirst({
        where: {
          id: data.incomeCategoryId,
          OR: [{ userId: null }, { userId }],
        },
        select: { id: true },
      });
      if (existing) incomeCategoryId = existing.id;
    }
  } else if (data.kind === "BOX") {
    if (!data.boxId) return { success: false, error: "Pick a box" };
    const box = await prisma.box.findFirst({
      where: { id: data.boxId, userId, isArchived: false },
    });
    if (!box) return { success: false, error: "Box not found" };
    boxId = box.id;
  }

  await prisma.recurringRule.updateMany({
    where: { id, userId },
    data: {
      kind: data.kind,
      amount: data.amount,
      dayOfMonth: data.dayOfMonth,
      frequency: data.frequency ?? "MONTHLY",
      dayOfWeek: data.frequency === "WEEKLY" ? data.dayOfWeek : null,
      monthOfYear: data.frequency === "YEARLY" ? data.monthOfYear : null,
      isMonthEnd: data.frequency !== "WEEKLY" && (data.isMonthEnd ?? false),
      bucket,
      categoryId,
      incomeCategoryId,
      boxId,
      note: data.note ?? null,
    },
  });

  revalidatePath("/dashboard/recurring");
  revalidatePath("/dashboard");
  return { success: true };
}
