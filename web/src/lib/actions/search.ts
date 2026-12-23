"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export type TransactionSearchResult = {
  id: string;
  kind: "Expense" | "Income";
  note: string;
  href: string;
};

export async function searchTransactions(
  query: string,
): Promise<TransactionSearchResult[]> {
  const session = await auth();
  if (!session?.user?.id || typeof query !== "string") return [];
  const term = query.trim().slice(0, 100);
  if (term.length < 2) return [];
  const where = {
    userId: session.user.id,
    isDeleted: false,
    OR: [
      { note: { contains: term, mode: "insensitive" as const } },
      { rawText: { contains: term, mode: "insensitive" as const } },
    ],
  };
  const [expenses, income] = await Promise.all([
    prisma.expense.findMany({
      where,
      take: 5,
      orderBy: { date: "desc" },
      select: { id: true, note: true },
    }),
    prisma.income.findMany({
      where: {
        ...where,
        OR: [
          ...where.OR,
          { source: { contains: term, mode: "insensitive" as const } },
        ],
      },
      take: 5,
      orderBy: { date: "desc" },
      select: { id: true, note: true, source: true },
    }),
  ]);
  return [
    ...expenses.map((row) => ({
      id: row.id,
      kind: "Expense" as const,
      note: row.note || "Expense",
      href: `/dashboard/transactions?type=expense&search=${encodeURIComponent(term)}`,
    })),
    ...income.map((row) => ({
      id: row.id,
      kind: "Income" as const,
      note: row.note || row.source || "Income",
      href: `/dashboard/transactions?type=income&search=${encodeURIComponent(term)}`,
    })),
  ];
}
