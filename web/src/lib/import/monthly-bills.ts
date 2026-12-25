import type { Bucket } from "@prisma/client";

type Charge = {
  id: string;
  batchId: string | null;
  date: string; // Local YYYY-MM-DD
  amount: number;
  note: string | null;
  bucket: Bucket;
  categoryId: string | null;
};

export type MonthlyBill = {
  id: string;
  note: string;
  amount: number;
  bucket: Bucket;
  categoryId: string | null;
  dayOfMonth: number;
  isMonthEnd: boolean;
  lastMonth: string;
};

const key = (note: string | null) =>
  note?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
const monthIndex = (date: string) =>
  Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
const day = (date: string) => Number(date.slice(8));
const endOfMonth = (date: string) =>
  day(date) ===
  new Date(
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0),
  ).getUTCDate();

// Only suggest a fixed bill if there was one payment per month, with the
// same payee and amount, in two consecutive months surrounding this import.
export function findMonthlyBills(
  charges: Charge[],
  batchId: string,
  activeRules: { note: string | null; amount: number }[],
): MonthlyBill[] {
  const byPayee = new Map<string, Charge[]>();
  for (const charge of charges) {
    const payee = key(charge.note);
    if (
      !/\p{L}/u.test(payee) ||
      /^(unknown|cash|atm|transfer|upi|payment|withdrawal|debit)$/i.test(payee)
    )
      continue;
    const group = byPayee.get(payee) ?? [];
    group.push(charge);
    byPayee.set(payee, group);
  }
  const bills: MonthlyBill[] = [];
  for (const [payee, group] of byPayee) {
    group.sort((a, b) => b.date.localeCompare(a.date));
    const [last, previous, older] = group;
    if (!previous || !last.note || last.amount !== previous.amount) continue;
    if (last.batchId !== batchId && previous.batchId !== batchId) continue;
    if (monthIndex(last.date) - monthIndex(previous.date) !== 1) continue;
    if (older && monthIndex(older.date) === monthIndex(previous.date)) continue;
    const isMonthEnd = endOfMonth(last.date) && endOfMonth(previous.date);
    if (!isMonthEnd && Math.abs(day(last.date) - day(previous.date)) > 2)
      continue;
    if (
      activeRules.some(
        (rule) => key(rule.note) === payee && rule.amount === last.amount,
      )
    )
      continue;
    bills.push({
      id: last.id,
      note: last.note.trim(),
      amount: last.amount,
      bucket: last.bucket,
      categoryId: last.categoryId,
      dayOfMonth: day(last.date),
      isMonthEnd,
      lastMonth: last.date.slice(0, 7),
    });
  }
  return bills;
}
