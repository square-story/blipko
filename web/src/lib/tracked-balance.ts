import { prisma } from "@/lib/prisma";
import { CARRY_INCOME_CATEGORY } from "@/lib/budget";

// Same cash movements as Telegram /balance. The starting amount is a
// snapshot, so no historical import, salary estimate or carry is added to it.
export async function trackedBalance(
  userId: string,
  anchor: number,
  from: Date,
) {
  const scope = {
    userId,
    isDeleted: false,
    date: { gte: from, lt: new Date() },
  };
  const moved = { ...scope, isTracking: false };
  const [income, expenses, movedIn, movedOut] = await prisma.$transaction([
    prisma.income.aggregate({
      where: { ...scope, NOT: { category: { name: CARRY_INCOME_CATEGORY } } },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: { ...scope, NOT: { category: { name: "Carried Forward" } } },
      _sum: { amount: true },
    }),
    prisma.boxEntry.aggregate({
      where: { ...moved, direction: "IN", sourceIncomeId: { not: null } },
      _sum: { amount: true },
    }),
    prisma.boxEntry.aggregate({
      where: {
        ...moved,
        direction: "OUT",
        OR: [{ source: "LINKED" }, { sourceExpenseId: { not: null } }],
      },
      _sum: { amount: true },
    }),
  ]);
  const net =
    Number(income._sum.amount) +
    Number(movedIn._sum.amount) -
    Number(expenses._sum.amount) -
    Number(movedOut._sum.amount);
  return Math.round((anchor + net) * 100) / 100;
}
