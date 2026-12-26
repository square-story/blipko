"use server";

import { z } from "zod";
import { Bucket, Prisma } from "@prisma/client";
import { isValidTimezone } from "@/lib/time";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import {
  CURRENCIES,
  PLAN_OPTIONS,
  localeForCurrency,
  suggestCategoryBudgets,
  type SelectedLeaf,
} from "@/lib/budget";

export interface OnboardingLeaf {
  name: string;
  bucket: Bucket;
  weight: number;
}

export interface OnboardingGroup {
  key: string; // system group row id
  name: string;
  bucket: Bucket;
  children: OnboardingLeaf[];
}

// The category taxonomy for onboarding, sourced from the seeded system
// categories (userId = null) — single source of truth, no web-side duplicate.
export async function getOnboardingTaxonomy(): Promise<OnboardingGroup[]> {
  const session = await auth();
  if (!session?.user?.id) return [];

  const rows = await prisma.category.findMany({
    where: { userId: null },
    select: {
      id: true,
      name: true,
      bucket: true,
      isGroup: true,
      parentId: true,
      weight: true,
    },
    orderBy: { name: "asc" },
  });

  return rows
    .filter((r) => r.isGroup)
    .map((g) => ({
      key: g.id,
      name: g.name,
      bucket: g.bucket,
      children: rows
        .filter((r) => !r.isGroup && r.parentId === g.id)
        .map((r) => ({ name: r.name, bucket: r.bucket, weight: r.weight })),
    }))
    .filter((g) => g.children.length > 0);
}

const schema = z.object({
  monthlyIncome: z.number().nonnegative().max(1_000_000_000).multipleOf(0.01),
  currency: z
    .string()
    .refine((value) => CURRENCIES.some((c) => c.value === value)),
  openingBalance: z
    .number()
    .min(0)
    .max(1_000_000_000)
    .multipleOf(0.01)
    .optional(),
  plan: z.enum(PLAN_OPTIONS.map((option) => option.id)).optional(),
  goal: z
    .object({
      name: z.string().trim().min(1).max(50),
      targetAmount: z.number().positive().max(1_000_000_000).multipleOf(0.01),
    })
    .optional(),
  payday: z.number().int().min(1).max(28).optional(),
  timezone: z
    .string()
    .min(1)
    .max(64)
    .refine(isValidTimezone, "Invalid timezone")
    .optional(),
  notificationDosage: z.enum(["OFF", "GENTLE", "AGGRESSIVE", "RELENTLESS"]),
  // Individually-selected leaf category names (globally unique in the taxonomy).
  leafNames: z.array(z.string()).default([]),
});

export type SubmitOnboardingInput = z.infer<typeof schema>;

// Persists the whole onboarding wizard in one transaction: income + currency +
// reminder dosage on the User, the selected plan and optional savings box, and the chosen
// leaf categories (resolved against the DB system taxonomy) cloned per-user with
// suggested budgets.
export async function submitOnboarding(
  input: SubmitOnboardingInput,
): Promise<{ success: boolean; message?: string }> {
  const session = await auth();
  if (!session?.user?.id) return { success: false, message: "Unauthorized" };

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Invalid onboarding data",
    };
  }
  const d = parsed.data;
  const userId = session.user.id;

  // Resolve the selected leaf names against the system taxonomy (userId = null)
  // to get each leaf's bucket + weight + parent group. Unknown names ignored.
  const leafRows = d.leafNames.length
    ? await prisma.category.findMany({
        where: { userId: null, isGroup: false, name: { in: d.leafNames } },
        select: { name: true, bucket: true, weight: true, parentId: true },
      })
    : [];

  if (
    d.goal &&
    (await prisma.box.findUnique({
      where: { userId_name: { userId, name: d.goal.name } },
      select: { id: true },
    }))
  ) {
    return {
      success: false,
      message:
        "You already have a box with that name. Choose another goal name.",
    };
  }

  const parentIds = [
    ...new Set(
      leafRows.map((l) => l.parentId).filter((id): id is string => !!id),
    ),
  ];
  const parents = parentIds.length
    ? await prisma.category.findMany({
        where: { id: { in: parentIds } },
        select: { id: true, name: true, bucket: true },
      })
    : [];
  const parentById = new Map(parents.map((p) => [p.id, p]));

  const leaves: SelectedLeaf[] = leafRows.map((l) => ({
    name: l.name,
    bucket: l.bucket,
    weight: l.weight,
  }));
  const split = (PLAN_OPTIONS.find((p) => p.id === d.plan) ?? PLAN_OPTIONS[0])
    .split;
  const budgets = suggestCategoryBudgets(d.monthlyIncome, split, leaves);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: {
        id: userId,
        hasOnboarded: false,
        OR: [{ onboardingStep: null }, { onboardingStep: { not: "extras" } }],
      },
      data: {
        monthlyIncome: d.monthlyIncome,
        ...(d.openingBalance !== undefined && {
          balanceAnchor: d.openingBalance,
          balanceAnchorAt: new Date(),
        }),
        currency: d.currency,
        locale: localeForCurrency(d.currency),
        ...(d.payday !== undefined ? { payday: d.payday } : {}),
        ...(d.timezone ? { timezone: d.timezone } : {}),
        notificationDosage: d.notificationDosage,
        onboardingStep: "extras",
        onboardingDraft: Prisma.DbNull,
      },
    });

    await tx.budgetConfig.upsert({
      where: { userId },
      create: { userId, ...split },
      update: split,
    });

    if (d.goal) {
      await tx.box.create({ data: { userId, ...d.goal } });
    }

    // Clone the selected leaves under per-user copies of their parent group,
    // idempotent by (userId, name).
    for (const parentId of parentIds) {
      const parent = parentById.get(parentId);
      if (!parent) continue;
      const groupRow =
        (await tx.category.findFirst({
          where: { userId, name: parent.name },
        })) ??
        (await tx.category.create({
          data: {
            userId,
            name: parent.name,
            bucket: parent.bucket,
            isGroup: true,
          },
        }));

      for (const leaf of leafRows.filter((l) => l.parentId === parentId)) {
        const exists = await tx.category.findFirst({
          where: { userId, name: leaf.name },
        });
        if (exists) continue;
        await tx.category.create({
          data: {
            userId,
            name: leaf.name,
            bucket: leaf.bucket,
            parentId: groupRow.id,
            monthlyBudget: d.monthlyIncome
              ? (budgets.get(leaf.name) ?? null)
              : null,
          },
        });
      }
    }
  });

  // Refresh the category choices for statement review. This also makes the
  // optional final step resumable when the user reloads the dashboard.
  revalidatePath("/dashboard/categories");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function markOnboardingComplete(): Promise<{ success: boolean }> {
  const session = await auth();
  if (!session?.user?.id) return { success: false };

  // Telegram may already have finished setup while this dialog was open.
  const { count } = await prisma.user.updateMany({
    where: {
      id: session.user.id,
      OR: [{ onboardingStep: "extras" }, { hasOnboarded: true }],
    },
    data: { hasOnboarded: true, onboardingStep: null },
  });
  if (!count) return { success: false };

  revalidatePath("/dashboard");
  return { success: true };
}
