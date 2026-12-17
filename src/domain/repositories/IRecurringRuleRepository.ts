import { Bucket, RecurringKind, RecurringRule } from "@prisma/client";
import { TxClient } from "./UnitOfWork";

export interface CreateRecurringRuleDTO {
  userId: string;
  kind: RecurringKind;
  amount: number;
  dayOfMonth: number;
  frequency?: "MONTHLY" | "WEEKLY" | "YEARLY";
  dayOfWeek?: number;
  monthOfYear?: number;
  isMonthEnd?: boolean;
  // bucket + categoryId are EXPENSE-only; incomeCategoryId is INCOME-only;
  // boxId is BOX-only. `kind` decides which apply.
  bucket?: Bucket | undefined;
  categoryId?: string | undefined;
  incomeCategoryId?: string | undefined;
  boxId?: string | undefined;
  note?: string | undefined;
}

export interface IRecurringRuleRepository {
  create(data: CreateRecurringRuleDTO): Promise<RecurringRule>;
  findByUserId(userId: string): Promise<RecurringRule[]>;
  findById(id: string): Promise<RecurringRule | null>;
  // All active rules; the scheduler checks occurrences in the owner's timezone.
  findAllActive(): Promise<RecurringRule[]>;
  markPosted(id: string, monthKey: string, tx?: TxClient): Promise<void>;
  delete(id: string, userId: string): Promise<void>;
}
