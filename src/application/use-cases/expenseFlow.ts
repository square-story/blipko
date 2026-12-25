import { upcomingBills } from "../../utils/upcomingBills";
import { IRecurringRuleRepository } from "../../domain/repositories/IRecurringRuleRepository";
import { Bucket, Expense, ExpenseSource, User } from "@prisma/client";
import { IExpenseRepository } from "../../domain/repositories/IExpenseRepository";
import { ICategoryRepository } from "../../domain/repositories/ICategoryRepository";
import { IBudgetConfigRepository } from "../../domain/repositories/IBudgetConfigRepository";
import { IIncomeRepository } from "../../domain/repositories/IIncomeRepository";
import { IMessagingPlatform } from "../interfaces/IMessagingPlatform";
import { txnCb } from "./txnCallback";
import { normalizeCategoryName } from "./categoryName";
import {
  BUCKET_META,
  bucketBudget,
  currentBudgetPeriod,
  effectiveMonthlyIncome,
  formatMoney,
  periodDayInfo,
  sanitizeMd,
} from "./budgetMath";

export interface ExpenseFlowDeps {
  recurring?: IRecurringRuleRepository | undefined;
  expenseRepository: IExpenseRepository;
  categoryRepository: ICategoryRepository;
  budgetConfigRepository: IBudgetConfigRepository;
  incomeRepository: IIncomeRepository;
  messageService: IMessagingPlatform;
}

export interface RecordExpenseArgs {
  user: User;
  platformUserId: string;
  amount: number;
  bucket: Bucket;
  rawText: string;
  confidence: number;
  note?: string | undefined;
  categoryName?: string | undefined;
  categoryId?: string | undefined;
  source?: ExpenseSource | undefined;
  parseLogId?: string | undefined;
  batchId?: string | undefined;
}

const DEFAULT_SPLIT = { needsPct: 50, wantsPct: 30, savingsPct: 20 };

// The confirmation line for a recorded expense (no budget context).
// Shared by the single-expense reply and each batch summary line.
export function buildExpenseLine(
  bucket: Bucket,
  categoryLabel: string,
  amount: number,
): string {
  const meta = BUCKET_META[bucket];
  return `✅ ${formatMoney(amount)} → ${meta.label} · ${sanitizeMd(categoryLabel)}`;
}

// Per-category budget line for a confirmation. Shows the cap remaining when the
// category has a monthlyBudget, an over-budget warning when it's exceeded, or
// just the cycle spend when the category is uncapped.
export function buildCategoryBudgetLine(
  label: string,
  monthlyBudget: number | null,
  spent: number,
): string {
  const name = sanitizeMd(label);
  if (monthlyBudget != null && monthlyBudget > 0) {
    const remaining = monthlyBudget - spent;
    if (remaining < 0) {
      return `⚠️ ${name}: ${formatMoney(-remaining)} over its ${formatMoney(monthlyBudget)} budget`;
    }
    return `📂 ${name}: ${formatMoney(remaining)} left of ${formatMoney(monthlyBudget)}`;
  }
  return `📂 ${name}: ${formatMoney(spent)} spent this cycle`;
}

// Per-bucket budget line. Full form adds safe-daily pace; over-budget (NEEDS/
// WANTS only — overshooting SAVINGS is good) shows a warning instead. The
// compact form is a terse sub-line used under each item in a batch summary.
export function buildBucketBudgetLine(
  bucket: Bucket,
  remaining: number,
  budget: number,
  remainingDays: number,
  opts?: { compact?: boolean; reserved?: number },
): string {
  const meta = BUCKET_META[bucket];
  if (opts?.compact) {
    return `   · ${meta.label}: ${formatMoney(remaining)} left`;
  }
  if (remaining < 0) {
    // Overshooting a savings target is good — not an over-budget warning.
    if (bucket === "SAVINGS") {
      return `${meta.emoji} ${meta.label}: ${formatMoney(-remaining)} beyond target`;
    }
    return `🟠 ${meta.label}: ${formatMoney(-remaining)} past budget`;
  }
  const reserved = opts?.reserved ?? 0;
  const safeDaily = Math.floor(
    Math.max(0, remaining - reserved) / Math.max(1, remainingDays),
  );
  const held = reserved ? ` · ${formatMoney(reserved)} reserved for bills` : "";
  return `${meta.emoji} ${meta.label}: ${formatMoney(remaining)} left of ${formatMoney(budget)}${held} · ${formatMoney(safeDaily)}/day safe`;
}

// Resolve a category name to a leaf id + label for a user, creating it if new.
// Expenses only ever attach to leaf categories — never a group row. If the name
// resolves to a group, it stays uncategorized (still lands in the right bucket).
// Returns the category's own bucket too, so an edit can re-derive the bucket
// from a changed category (create keeps its caller-supplied bucket).
// `createdCategory` lets the caller tell the user a new category was invented.
export async function resolveExpenseCategory(
  categoryRepository: ICategoryRepository,
  userId: string,
  bucket: Bucket,
  rawName?: string | undefined,
): Promise<{
  categoryId?: string | undefined;
  categoryLabel: string;
  bucket: Bucket;
  createdCategory: boolean;
}> {
  // An unusable name (blank, or a whole sentence) is treated as no category —
  // the expense stays uncategorized rather than writing junk to the DB.
  const name = normalizeCategoryName(rawName);

  let categoryId: string | undefined;
  let categoryLabel = name ?? "General";
  let resolvedBucket = bucket;
  let createdCategory = false;
  if (name) {
    const existing = await categoryRepository.findByNameForUser(userId, name);
    if (existing && !existing.isGroup) {
      // A match can be the shared system row — onboarding no longer pre-clones
      // the taxonomy, so most first spends land there. Give the user their own
      // copy (under their own group) before attaching anything to it; a system
      // categoryId is one the web ownership checks reject.
      const own =
        existing.userId === null
          ? await categoryRepository.materializeForUser(userId, existing.id)
          : existing;
      categoryId = own.id;
      categoryLabel = own.name;
      resolvedBucket = own.bucket;
    } else if (existing && existing.isGroup) {
      resolvedBucket = existing.bucket; // group → uncategorized, adopt its bucket
    } else {
      const created = await categoryRepository.create({ userId, name, bucket });
      categoryId = created.id;
      categoryLabel = created.name;
      createdCategory = true;
    }
  }
  return { categoryId, categoryLabel, bucket: resolvedBucket, createdCategory };
}

// Creates the expense and returns it plus the resolved category label. No
// messaging — callers decide how to reply (single confirmation vs batch summary).
export async function recordExpense(
  deps: ExpenseFlowDeps,
  args: RecordExpenseArgs,
): Promise<{
  expense: Expense;
  categoryLabel: string;
  createdCategory: boolean;
  bucket: Bucket;
}> {
  const { user, amount, bucket } = args;

  // Use a known leaf id when the caller already resolved one; otherwise
  // find-or-create by name.
  let categoryId = args.categoryId;
  let categoryLabel = args.categoryName ?? "General";
  let createdCategory = false;
  let resolvedBucket = bucket;
  if (!categoryId && args.categoryName) {
    const resolved = await resolveExpenseCategory(
      deps.categoryRepository,
      user.id,
      bucket,
      args.categoryName,
    );
    categoryId = resolved.categoryId;
    categoryLabel = resolved.categoryLabel;
    createdCategory = resolved.createdCategory;
    // A resolved LEAF owns the bucket — the same rule already stated in
    // ExpenseProcessor, RecurringSetupProcessor and PendingActionProcessor.
    // Without this, tapping "Wants" on a bkt: prompt saved bucket=WANTS against
    // a NEEDS category. Rare before, systematic once category memory makes the
    // category confidently non-null on exactly those low-confidence parses.
    if (resolved.categoryId) resolvedBucket = resolved.bucket;
  }

  const expense = await deps.expenseRepository.create({
    userId: user.id,
    amount,
    bucket: resolvedBucket,
    note: args.note,
    rawText: args.rawText,
    confidence: args.confidence,
    source: args.source,
    categoryId,
    parseLogId: args.parseLogId,
    batchId: args.batchId,
  });

  return { expense, categoryLabel, createdCategory, bucket: resolvedBucket };
}

// Shown once when a spend invents a category, so the user can fix it while it's
// still fresh instead of finding stray rows on the dashboard weeks later.
export const NEW_CATEGORY_LINE =
  "   · new category — rename or set a budget in the dashboard";

// Creates the expense, sends the confirmation + remaining-budget line, and links
// the confirmation message for later reply/undo. Shared by ExpenseProcessor
// (high-confidence path) and ConfirmBucketProcessor (post-button path).
export async function recordExpenseAndReply(
  deps: ExpenseFlowDeps,
  args: RecordExpenseArgs,
): Promise<string> {
  const { user, amount } = args;

  const { expense, categoryLabel, createdCategory, bucket } =
    await recordExpense(deps, args);

  const now = new Date();
  const { start, end } = currentBudgetPeriod(user.payday, now, user.timezone);
  const reserved = upcomingBills(
    (await deps.recurring?.findByUserId(user.id)) ?? [],
    now,
    end,
    user.timezone,
  );

  // Per-category budget line (only when the expense landed on a leaf category).
  let categoryLine: string | null = null;
  if (expense.categoryId) {
    const cat = await deps.categoryRepository.findById(expense.categoryId);
    const catSpent = await deps.expenseRepository.sumByCategoryForMonth(
      user.id,
      expense.categoryId,
      start,
      end,
    );
    const monthlyBudget =
      cat?.monthlyBudget != null ? Number(cat.monthlyBudget) : null;
    categoryLine = buildCategoryBudgetLine(
      categoryLabel,
      monthlyBudget,
      catSpent,
    );
  }

  // Remaining budget for this bucket this month (sum already includes the new expense).
  const spent = await deps.expenseRepository.sumByBucketForMonth(
    user.id,
    bucket,
    start,
    end,
  );
  const config =
    (await deps.budgetConfigRepository.findByUserId(user.id)) ?? DEFAULT_SPLIT;
  const [monthIncome, carried] = await Promise.all([
    deps.incomeRepository.sumEarnedForMonth(user.id, start, end),
    deps.incomeRepository.sumCarryForMonth(user.id, start, end),
  ]);
  const income = effectiveMonthlyIncome(
    Number(user.monthlyIncome ?? 0),
    monthIncome,
    carried,
  );
  const budget = bucketBudget(income, config, bucket);
  const remaining = budget - spent;
  const { remainingDays } = periodDayInfo(user.payday, now, user.timezone);

  const response = [
    buildExpenseLine(bucket, categoryLabel, amount),
    categoryLine,
    createdCategory ? NEW_CATEGORY_LINE : null,
    buildBucketBudgetLine(bucket, remaining, budget, remainingDays, {
      reserved: reserved[bucket],
    }),
  ]
    .filter(Boolean)
    .join("\n");

  // Send with quick-action buttons so the user can edit/delete without knowing
  // the reply trick; store the message id so replies can target this expense.
  const messageId = await deps.messageService.sendInteractiveMessage(
    args.platformUserId,
    response,
    [
      [
        { id: txnCb.hintedit("expense", expense.id), title: "✏️ Edit" },
        { id: txnCb.askdel("expense", expense.id), title: "🗑 Delete" },
      ],
    ],
  );
  if (messageId) {
    await deps.expenseRepository.updateConfirmationMessageId(
      expense.id,
      messageId,
    );
  }

  return response;
}
