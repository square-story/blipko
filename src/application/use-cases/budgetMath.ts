import { AsyncLocalStorage } from "node:async_hooks";
import { Bucket } from "@prisma/client";
import { zonedParts, zonedStartOfDayUtc, zonedYmd } from "../../utils/time";

// Default timezone for day/cycle math when a caller doesn't pass the user's tz.
// Keeps the app IST-correct regardless of the server clock; scheduling callers
// pass the user's own timezone.
const DEFAULT_TZ = "Asia/Kolkata";

export const BUCKET_META: Record<Bucket, { label: string; emoji: string }> = {
  NEEDS: { label: "Needs", emoji: "🏠" },
  WANTS: { label: "Wants", emoji: "🎯" },
  SAVINGS: { label: "Savings", emoji: "💰" },
};

export interface BudgetSplit {
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
}

// First day of the current month (inclusive) to first day of next month (exclusive).
export function currentMonthRange(now: Date = new Date()): {
  start: Date;
  end: Date;
} {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return { start, end };
}

// Clamp a payday to a safe 1–28 (no Feb/30-day edge cases).
function clampPayday(payday: number): number {
  return Math.min(Math.max(Math.floor(payday) || 1, 1), 28);
}

// The current budget cycle [start, end): from the most recent payday on/before
// `now` to the next payday. payday=1 reproduces the calendar month.
export function currentBudgetPeriod(
  payday: number,
  now: Date = new Date(),
  tz: string = DEFAULT_TZ,
): { start: Date; end: Date } {
  const d = clampPayday(payday);
  const { year: y, month: m, day } = zonedParts(now, tz); // month is 1-12
  if (day >= d) {
    return {
      start: zonedStartOfDayUtc(y, m, d, tz),
      end: zonedStartOfDayUtc(y, m + 1, d, tz),
    };
  }
  return {
    start: zonedStartOfDayUtc(y, m - 1, d, tz),
    end: zonedStartOfDayUtc(y, m, d, tz),
  };
}

// The `n` most recent COMPLETE cycles (excludes the current partial one), newest
// first. Steps back one cycle at a time via currentBudgetPeriod so 28–31-day
// months are handled correctly. Used for cycle-vs-cycle comparison.
export function previousCycles(
  payday: number,
  n: number,
  now: Date = new Date(),
  tz: string = DEFAULT_TZ,
): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  let ref = currentBudgetPeriod(payday, now, tz).start; // start of current cycle
  for (let i = 0; i < n; i++) {
    const prev = currentBudgetPeriod(
      payday,
      new Date(ref.getTime() - 86400000),
      tz,
    );
    out.push(prev);
    ref = prev.start;
  }
  return out;
}

export function bucketPct(split: BudgetSplit, bucket: Bucket): number {
  switch (bucket) {
    case "NEEDS":
      return split.needsPct;
    case "WANTS":
      return split.wantsPct;
    case "SAVINGS":
      return split.savingsPct;
  }
}

export function bucketBudget(
  monthlyIncome: number,
  split: BudgetSplit,
  bucket: Bucket,
): number {
  return (monthlyIncome * bucketPct(split, bucket)) / 100;
}

// The income to budget against this month: the expected salary is a floor, and
// actual income logged this month expands it above that floor. Lets salaried
// and variable-income users share one rule (gig users set expected = 0).
//
// Money carried over from last cycle is ADDED on top of that floor, not folded
// into it — a floor would swallow it whole for anyone whose expected salary is
// larger than what they have logged so far, which is most users early in a
// cycle. It is excluded from `incomeThisMonth` by its countsAsEarnings:false
// category, so adding it here counts it exactly once.
export function effectiveMonthlyIncome(
  expected: number,
  incomeThisMonth: number,
  carriedForward = 0,
): number {
  return Math.max(expected, incomeThisMonth) + carriedForward;
}

const moneyContext = new AsyncLocalStorage<{
  currency: string;
  locale: string;
}>();

export function withCurrency<T>(
  user: { currency: string; locale: string },
  fn: () => T,
): T {
  return moneyContext.run({ currency: user.currency, locale: user.locale }, fn);
}

export function formatMoney(
  amount: number,
  preferences = moneyContext.getStore(),
): string {
  const currency = preferences?.currency || "INR";
  const locale =
    preferences?.locale || (currency === "INR" ? "en-IN" : "en-US");
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

// The income line every summary shares. Gross is what landed and is what the
// user recognises; the budget is built on earnings. Printing only one makes the
// other look wrong — "I got 69k, why is my budget 62k?" — so name the gap, and
// only when there is one, to keep the common case short.
export function incomeBasisLine(
  gross: number,
  earned: number,
  effective: number,
  carriedForward = 0,
): string {
  // Carried-forward money is inside `gross` but outside `earned`, same as a
  // refund. Subtracting it here too keeps it out of the "doesn't raise the
  // budget" note — it is the one non-earning inflow that does raise it.
  const notCounted = gross - earned - carriedForward;
  const note =
    notCounted > 0
      ? ` — ${formatMoney(notCounted)} of that is money coming back, so it doesn't raise the budget`
      : "";
  return `Income ${formatMoney(gross)} (budget on ${formatMoney(effective)})${note}`;
}

export interface PeriodDayInfo {
  day: number; // 1-based day within the cycle
  daysInPeriod: number;
  remainingDays: number; // days left including today (>= 1)
}

// Opaque per-cycle key (the period start date) — scopes once-per-cycle nudges
// and could key other per-period state. payday=1 → e.g. "2026-06-01".
export function periodKey(
  payday: number,
  now: Date = new Date(),
  tz: string = DEFAULT_TZ,
): string {
  const { start } = currentBudgetPeriod(payday, now, tz);
  return zonedYmd(start, tz);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function periodDayInfo(
  payday: number,
  now: Date = new Date(),
  tz: string = DEFAULT_TZ,
): PeriodDayInfo {
  const { start, end } = currentBudgetPeriod(payday, now, tz);
  const daysInPeriod = Math.round(
    (end.getTime() - start.getTime()) / MS_PER_DAY,
  );
  const localDay = (instant: Date) => {
    const { year, month, day } = zonedParts(instant, tz);
    return Date.UTC(year, month - 1, day);
  };
  const day = (localDay(now) - localDay(start)) / MS_PER_DAY + 1;
  return {
    day,
    daysInPeriod,
    remainingDays: Math.max(1, daysInPeriod - day + 1),
  };
}

// Integer percentage of budget spent (0 when budget is 0).
export function pctSpent(spent: number, budget: number): number {
  if (budget <= 0) return 0;
  return Math.round((spent / budget) * 100);
}

// The 1-based cycle day on which spending at the average pace so far reaches
// `budget`, or null when there is nothing to warn about: too early to call a
// pace (day < 3), nothing spent, already over (the OVER nudge owns that), or
// the pace lasts the cycle.
export function projectedRunOut(
  spent: number,
  budget: number,
  day: number,
  daysInPeriod: number,
): number | null {
  if (day < 3 || spent <= 0 || spent >= budget) return null;
  const runOut = Math.ceil(budget / (spent / day));
  return runOut > daysInPeriod ? null : runOut;
}

// 10-char unicode progress bar, clamped to [0, width].
export function progressBar(pct: number, width = 10): string {
  const filled = Math.max(0, Math.min(width, Math.round((pct / 100) * width)));
  return "█".repeat(filled) + "░".repeat(width - filled);
}

// Strip legacy-Markdown control chars from user-supplied text so a stray
// underscore/asterisk in a note can't break the message formatting.
export function sanitizeMd(text: string): string {
  return text.replace(/[*_`[\]]/g, "").trim();
}

export interface SelectedLeaf {
  name: string;
  bucket: Bucket;
  weight: number;
}

// Suggest a monthly budget per selected leaf category. Each bucket's budget
// (income × split%) is split across the leaves in that bucket in proportion to
// their weights, normalized over only the leaves the user actually selected — so
// the per-category suggestions always add up to the bucket budget. Returns a map
// keyed by leaf name → rounded ₹ amount.
export function suggestCategoryBudgets(
  income: number,
  split: BudgetSplit,
  leaves: SelectedLeaf[],
): Map<string, number> {
  const result = new Map<string, number>();
  const buckets: Bucket[] = ["NEEDS", "WANTS", "SAVINGS"];
  for (const bucket of buckets) {
    const inBucket = leaves.filter((l) => l.bucket === bucket);
    const totalWeight = inBucket.reduce((s, l) => s + l.weight, 0);
    if (totalWeight <= 0) continue;
    const budget = bucketBudget(income, split, bucket);
    for (const leaf of inBucket) {
      result.set(leaf.name, Math.round((budget * leaf.weight) / totalWeight));
    }
  }
  return result;
}
