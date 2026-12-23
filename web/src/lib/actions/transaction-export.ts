"use server";

import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  getLedgerCounts,
  getLedgerRows,
  ledgerDateAfterDay,
  ledgerDateBound,
} from "@/lib/transaction-ledger";
import { transactionCsv } from "@/lib/transaction-csv";
import { zonedYmd } from "@/lib/time";

const day = z.union([z.literal(""), z.iso.date()]);
const exportScope = z
  .object({
    type: z.enum(["all", "expense", "income"]),
    from: day,
    to: day,
  })
  .refine(
    ({ from, to }) => !from || !to || from <= to,
    "Choose an end date on or after the start date.",
  );

export type ExportScope = z.infer<typeof exportScope>;

async function resolveExport(scope: ExportScope) {
  const session = await auth();
  if (!session?.user?.id)
    throw new Error("Sign in again to export transactions.");
  const userId = session.user.id;
  const { timezone } = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { timezone: true },
  });
  const { type, from, to } = exportScope.parse(scope);
  return {
    userId,
    timezone,
    filters: {
      type,
      from: ledgerDateBound(from, timezone),
      toExclusive: ledgerDateAfterDay(to, timezone),
    },
  };
}

export async function previewTransactionExport(scope: ExportScope) {
  const { userId, filters } = await resolveExport(scope);
  const { total, expenses, income } = await getLedgerCounts(userId, filters);
  return { total, expenses, income };
}

export async function exportTransactions(scope: ExportScope) {
  const { userId, filters, timezone } = await resolveExport(scope);
  const rows = await getLedgerRows(userId, filters);
  return {
    csv: transactionCsv(rows, timezone),
    filename: `blipko-transactions-${zonedYmd(new Date(), timezone)}.csv`,
  };
}
