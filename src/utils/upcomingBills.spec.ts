import { describe, expect, it } from "vitest";
import { upcomingBills } from "./upcomingBills";
import { Prisma } from "@prisma/client";

const base = {
  kind: "EXPENSE",
  bucket: "WANTS",
  amount: new Prisma.Decimal(20),
  isActive: true,
  dayOfMonth: 31,
  dayOfWeek: null,
  frequency: "MONTHLY",
  isMonthEnd: false,
  monthOfYear: null,
  lastPostedKey: null,
} as const;

describe("upcoming bills", () => {
  it("reserves month end and annual bills on local today, excluding posted charges and payday", () => {
    expect(
      upcomingBills(
        [
          base,
          { ...base, frequency: "YEARLY", monthOfYear: 2, bucket: "NEEDS" },
          { ...base, lastPostedKey: "2026-02" },
          { ...base, isActive: false },
          { ...base, kind: "INCOME" },
          { ...base, kind: "BOX" },
          { ...base, dayOfMonth: 1 },
        ],
        new Date("2026-02-27T20:00Z"),
        new Date("2026-02-28T18:30Z"),
        "Asia/Kolkata",
      ),
    ).toEqual({ WANTS: 20, NEEDS: 20, SAVINGS: 0 });
  });

  it("counts every remaining weekly occurrence across daylight saving changes", () => {
    expect(
      upcomingBills(
        [
          {
            ...base,
            frequency: "WEEKLY",
            dayOfWeek: 0,
            lastPostedKey: "W:2026-03-08",
          },
        ],
        new Date("2026-03-08T05:00Z"),
        new Date("2026-03-29T04:00Z"),
        "America/New_York",
      ).WANTS,
    ).toBe(40);
  });
});
