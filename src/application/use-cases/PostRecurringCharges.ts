import { withCurrency } from "./budgetMath";
import { RecurringRule, User } from "@prisma/client";
import { IRecurringRuleRepository } from "../../domain/repositories/IRecurringRuleRepository";
import { IExpenseRepository } from "../../domain/repositories/IExpenseRepository";
import { IIncomeRepository } from "../../domain/repositories/IIncomeRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { ICategoryRepository } from "../../domain/repositories/ICategoryRepository";
import { IBoxRepository } from "../../domain/repositories/IBoxRepository";
import { RunInTransaction } from "../../domain/repositories/UnitOfWork";
import { IMessagingPlatform } from "../interfaces/IMessagingPlatform";
import { recurringOccurrenceKey } from "../../utils/recurringSchedule";
import { postRecurringRule } from "./postRecurringRule";
import { inLocalHourWindow, zonedParts } from "../../utils/time";

// Recurring rules auto-post in the 06:00-09:59 window of the owner's local
// timezone. A window and not a single hour because the cron tick drifts and is
// sometimes dropped; `lastPostedKey` keeps it to one post per occurrence.
const RECURRING_HOUR = 6;
const RECURRING_WINDOW_HOURS = 4;

export interface PostRecurringChargesResult {
  failures?: number;
  posted: number;
}

// Daily job: auto-posts due calendar occurrences and DMs the user.
// Idempotent via lastPostedKey and independent of the payday cycle.
export class PostRecurringChargesUseCase {
  constructor(
    private readonly recurringRuleRepository: IRecurringRuleRepository,
    private readonly expenseRepository: IExpenseRepository,
    private readonly incomeRepository: IIncomeRepository,
    private readonly userRepository: IUserRepository,
    private readonly categoryRepository: ICategoryRepository,
    private readonly messageService: IMessagingPlatform,
    private readonly runTransaction: RunInTransaction,
    private readonly boxRepository: IBoxRepository,
  ) {}

  // Runs each active rule against its owner's local date/hour. `now` and `force`
  // come from the cron tick; `force` bypasses the local-hour gate for testing.
  async execute(
    now: Date = new Date(),
    force = false,
  ): Promise<PostRecurringChargesResult> {
    const rules = await this.recurringRuleRepository.findAllActive();
    const userCache = new Map<string, User | null>();

    let failures = 0;
    let posted = 0;
    for (const rule of rules) {
      try {
        let user = userCache.get(rule.userId);
        if (user === undefined) {
          user = await this.userRepository.findById(rule.userId);
          userCache.set(rule.userId, user);
        }
        if (!user?.telegramId) continue;

        const { year, month, day } = zonedParts(now, user.timezone);
        if (
          !force &&
          !inLocalHourWindow(
            now,
            user.timezone,
            RECURRING_HOUR,
            RECURRING_WINDOW_HOURS,
          )
        )
          continue;

        const monthKey = recurringOccurrenceKey(rule, { year, month, day });
        if (!monthKey || rule.lastPostedKey === monthKey) continue;
        // Newly created weekly rules start at their next selected weekday.
        if (rule.frequency === "WEEKLY" && rule.createdAt) {
          const created = zonedParts(rule.createdAt, user.timezone);
          const createdKey = `${created.year}-${String(created.month).padStart(2, "0")}-${String(created.day).padStart(2, "0")}`;
          if (monthKey.slice(2) < createdKey) continue;
        }

        await withCurrency(user, () =>
          this.post(rule, monthKey, user.telegramId!),
        );
        posted++;
      } catch (err) {
        failures++;
        // One rule's failure must not abort the batch.
        console.error(`Recurring post failed for rule ${rule.id}:`, err);
      }
    }
    return { ...(failures && { failures }), posted };
  }

  private async post(
    rule: RecurringRule,
    monthKey: string,
    telegramId: string,
  ): Promise<void> {
    const summary = await postRecurringRule(
      {
        recurringRuleRepository: this.recurringRuleRepository,
        expenseRepository: this.expenseRepository,
        incomeRepository: this.incomeRepository,
        categoryRepository: this.categoryRepository,
        boxRepository: this.boxRepository,
        runTransaction: this.runTransaction,
      },
      rule,
      monthKey,
    );
    if (!summary) return; // nothing posted (e.g. the linked box was removed)

    // Box contributions aren't reversible via "undo" (it targets expenses/income).
    const undoHint = rule.kind === "BOX" ? "" : ' — reply "undo" to remove.';
    await this.messageService.sendMessage({
      to: telegramId,
      body: `📌 Auto-logged ${summary}${undoHint}`,
    });
  }
}
