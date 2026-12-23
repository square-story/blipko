"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const selected = z
  .array(
    z.object({
      id: z.string().min(1).max(150),
      type: z.enum(["expense", "income"]),
    }),
  )
  .min(1)
  .max(100);

export async function deleteSelectedTransactions(
  input: { id: string; type: "expense" | "income" }[],
) {
  const session = await auth();
  const parsed = selected.safeParse(input);
  if (!session?.user?.id || !parsed.success) return false;
  const userId = session.user.id;
  const ids = (kind: "income" | "expense") =>
    parsed.data.filter((row) => row.type === kind).map((row) => row.id);
  const data = { isDeleted: true, deletedAt: new Date() };
  await prisma.$transaction([
    prisma.expense.updateMany({
      where: { userId, id: { in: ids("expense") }, isDeleted: false },
      data,
    }),
    prisma.income.updateMany({
      where: { userId, id: { in: ids("income") }, isDeleted: false },
      data,
    }),
  ]);
  revalidatePath("/dashboard", "layout");
  return true;
}
