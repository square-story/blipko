import { describe, expect, it } from "vitest";
import { recurringOccurrenceKey, recurringOnDate } from "./recurringSchedule";

describe("recurring schedules", () => {
  it("preserves monthly keys and catches up after a missed day", () => {
    expect(
      recurringOccurrenceKey(
        { dayOfMonth: 5 },
        { year: 2026, month: 12, day: 4 },
      ),
    ).toBeNull();
    expect(
      recurringOccurrenceKey(
        { dayOfMonth: 5 },
        { year: 2026, month: 12, day: 6 },
      ),
    ).toBe("2026-12");
  });
  it("clamps day 31 and handles leap years and explicit month end", () => {
    expect(
      recurringOnDate({ dayOfMonth: 31 }, { year: 2026, month: 2, day: 28 }),
    ).toBe(true);
    expect(
      recurringOnDate({ dayOfMonth: 31 }, { year: 2028, month: 2, day: 28 }),
    ).toBe(false);
    expect(
      recurringOnDate(
        { dayOfMonth: 1, isMonthEnd: true },
        { year: 2028, month: 2, day: 29 },
      ),
    ).toBe(true);
  });
  it("uses a distinct weekly occurrence across month/year boundaries", () => {
    const monday = { frequency: "WEEKLY", dayOfWeek: 1, dayOfMonth: 1 };
    expect(
      recurringOccurrenceKey(monday, { year: 2027, month: 1, day: 1 }),
    ).toBe("W:2026-12-28");
    expect(
      recurringOccurrenceKey(monday, { year: 2027, month: 1, day: 4 }),
    ).toBe("W:2027-01-04");
    expect(recurringOnDate(monday, { year: 2027, month: 1, day: 4 })).toBe(
      true,
    );
  });
  it("posts annual February 29 on February 28 outside leap years", () => {
    const annual = { frequency: "YEARLY", monthOfYear: 2, dayOfMonth: 29 };
    expect(
      recurringOccurrenceKey(annual, { year: 2027, month: 1, day: 31 }),
    ).toBeNull();
    expect(
      recurringOccurrenceKey(annual, { year: 2027, month: 2, day: 28 }),
    ).toBe("Y:2027");
    expect(recurringOnDate(annual, { year: 2027, month: 3, day: 29 })).toBe(
      false,
    );
  });
});
