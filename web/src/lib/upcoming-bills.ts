import type { RecurringRule } from "@prisma/client";
import { recurringOnDate, recurringOccurrenceKey } from "./recurring-schedule";
import { zonedParts } from "./time";

type Rule = Pick<
  RecurringRule,
  | "kind"
  | "bucket"
  | "amount"
  | "lastPostedKey"
  | "isActive"
  | "frequency"
  | "dayOfMonth"
  | "dayOfWeek"
  | "monthOfYear"
  | "isMonthEnd"
>;

// Iterate calendar days, not elapsed hours, through the owner's last day
// before payday. Today still counts until the automatic posting succeeds.
export function upcomingBills(rules: Rule[], now: Date, end: Date, tz: string) {
  const totals = { NEEDS: 0, WANTS: 0, SAVINGS: 0 };
  const localDay = (instant: Date) => {
    const { year, month, day } = zonedParts(instant, tz);
    return Date.UTC(year, month - 1, day);
  };
  const stop = localDay(end);
  const expenses = rules.filter((r) => r.isActive && r.kind === "EXPENSE");
  for (let t = localDay(now); t < stop; t += 86400000) {
    const d = new Date(t);
    const date = {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
    };
    for (const rule of expenses) {
      if (
        !recurringOnDate(rule, date) ||
        recurringOccurrenceKey(rule, date) === rule.lastPostedKey
      )
        continue;
      totals[rule.bucket ?? "NEEDS"] += Number(rule.amount);
    }
  }
  return totals;
}
