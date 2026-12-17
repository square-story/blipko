import { z } from "zod";

// A repeating income, expense, or box contribution.
export const recurringRuleSchema = z
  .object({
    kind: z.enum(["INCOME", "EXPENSE", "BOX"]),
    amount: z.number().positive("Must be positive").max(1_000_000_000),
    dayOfMonth: z.number().int().min(1).max(31, "Use a day from 1 to 31"),
    frequency: z.enum(["MONTHLY", "WEEKLY", "YEARLY"]).optional(),
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    monthOfYear: z.number().int().min(1).max(12).optional(),
    isMonthEnd: z.boolean().optional(),
    bucket: z.enum(["NEEDS", "WANTS", "SAVINGS"]).optional(),
    categoryId: z.string().trim().max(50).optional(),
    // INCOME rules only. A separate field because income has its own taxonomy
    // and no bucket; `kind` decides which of the two applies.
    incomeCategoryId: z.string().trim().max(50).optional(),
    boxId: z.string().trim().max(50).optional(),
    note: z.string().trim().max(100).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.frequency === "WEEKLY" && data.dayOfWeek === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["dayOfWeek"],
        message: "Choose a weekday",
      });
    if (data.frequency === "YEARLY" && data.monthOfYear === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["monthOfYear"],
        message: "Choose a month",
      });
  });

export type RecurringRuleInput = z.infer<typeof recurringRuleSchema>;
