import { describe, expect, it } from "vitest";
import { recurringRuleSchema } from "./recurring";
const base = { kind: "EXPENSE", amount: 100, dayOfMonth: 1 };
describe("recurring schedule validation", () => {
  it("preserves old monthly input and accepts day 31/month end", () => {
    expect(recurringRuleSchema.safeParse(base).success).toBe(true);
    expect(
      recurringRuleSchema.safeParse({ ...base, dayOfMonth: 31 }).success,
    ).toBe(true);
    expect(
      recurringRuleSchema.safeParse({ ...base, isMonthEnd: true }).success,
    ).toBe(true);
    expect(
      recurringRuleSchema.safeParse({ ...base, dayOfMonth: 32 }).success,
    ).toBe(false);
  });
  it("requires a valid weekday for weekly rules", () => {
    expect(
      recurringRuleSchema.safeParse({ ...base, frequency: "WEEKLY" }).success,
    ).toBe(false);
    expect(
      recurringRuleSchema.safeParse({
        ...base,
        frequency: "WEEKLY",
        dayOfWeek: 0,
      }).success,
    ).toBe(true);
    expect(
      recurringRuleSchema.safeParse({
        ...base,
        frequency: "WEEKLY",
        dayOfWeek: 7,
      }).success,
    ).toBe(false);
  });
  it("requires a valid month for annual rules", () => {
    expect(
      recurringRuleSchema.safeParse({ ...base, frequency: "YEARLY" }).success,
    ).toBe(false);
    expect(
      recurringRuleSchema.safeParse({
        ...base,
        frequency: "YEARLY",
        monthOfYear: 2,
        dayOfMonth: 29,
      }).success,
    ).toBe(true);
    expect(
      recurringRuleSchema.safeParse({
        ...base,
        frequency: "YEARLY",
        monthOfYear: 13,
      }).success,
    ).toBe(false);
  });
});
