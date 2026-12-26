"use server";

import { createHmac } from "node:crypto";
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

type Selection = z.infer<typeof selected>;
type Receipt = { at: number; signature: string };

function sign(userId: string, rows: Selection, at: number) {
  return createHmac("sha256", process.env.AUTH_SECRET!)
    .update(JSON.stringify(["undo-delete", userId, rows, at]))
    .digest("hex");
}

async function change(input: Selection, receipt?: Receipt) {
  const session = await auth();
  const parsed = selected.safeParse(input);
  if (!session?.user?.id || !parsed.success) return false;
  const userId = session.user.id;
  const rows = parsed.data;
  const now = Date.now();
  const at = receipt ? receipt.at : now;
  const signature = sign(userId, rows, at);
  if (
    receipt &&
    (receipt.signature !== signature || now - at > 60_000 || at > now)
  )
    return false;
  const ids = (kind: "income" | "expense") =>
    rows.filter((row) => row.type === kind).map((row) => row.id);
  const deleted = { isDeleted: true, deletedAt: new Date(at) };
  const active = { isDeleted: false, deletedAt: null };
  const match = receipt ? deleted : active;
  const data = receipt ? active : deleted;
  await prisma.$transaction(async (tx) => {
    const expenses = await tx.expense.updateMany({
      where: { userId, id: { in: ids("expense") }, ...match },
      data,
    });
    const income = await tx.income.updateMany({
      where: { userId, id: { in: ids("income") }, ...match },
      data,
    });
    if (expenses.count + income.count !== rows.length)
      throw new Error("Selection changed. Refresh and try again.");
  });
  revalidatePath("/dashboard", "layout");
  return { at, signature };
}

export async function deleteSelectedTransactions(input: Selection) {
  return change(input);
}

export async function undoTransactionDeletion(
  input: Selection,
  receipt: Receipt,
) {
  if (!receipt) return false;
  return Boolean(await change(input, receipt));
}
