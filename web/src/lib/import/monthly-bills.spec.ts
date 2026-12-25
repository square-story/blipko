import { describe, expect, it } from "vitest";
import { findMonthlyBills } from "./monthly-bills";

const charge = (
  date: string,
  amount = 99,
  note = "Internet",
  batchId = "new",
) => ({
  date,
  amount,
  note,
  batchId,
  id: date,
  bucket: "NEEDS" as const,
  categoryId: "utilities",
});

describe("fixed monthly bills", () => {
  it("compares consecutive months across statements and year boundaries", () => {
    expect(
      findMonthlyBills(
        [charge("2025-12-10", 99, " internet ", "older"), charge("2026-01-12")],
        "new",
        [],
      ),
    ).toEqual([
      {
        id: "2026-01-12",
        note: "Internet",
        categoryId: "utilities",
        bucket: "NEEDS",
        dayOfMonth: 12,
        isMonthEnd: false,
        amount: 99,
        lastMonth: "2026-01",
      },
    ]);
  });
  it("recognizes the end of February even after a 31-day month", () => {
    expect(
      findMonthlyBills([charge("2025-02-28"), charge("2025-01-31")], "new", []),
    ).toMatchObject([{ isMonthEnd: true }]);
  });
  it.each([
    [charge("2026-01-01")],
    [charge("2026-01-01"), charge("2026-03-01")],
    [charge("2026-01-01"), charge("2026-02-06")],
    [charge("2026-01-01"), charge("2026-02-01", 100)],
    [charge("2026-01-01"), charge("2026-02-01", 99, "Groceries")],
    [charge("2026-01-01"), charge("2026-02-01"), charge("2026-01-02")],
    [charge("2026-01-01", 99, "Unknown"), charge("2026-02-01", 99, "Unknown")],
  ])("ignores ambiguous or inconsistent purchases %#", (...rows) => {
    expect(findMonthlyBills(rows, "new", [])).toEqual([]);
  });
  it("skips unrelated imports and existing rules", () => {
    const rows = [charge("2026-01-12"), charge("2026-02-12")];
    expect(findMonthlyBills(rows, "other", [])).toEqual([]);
    expect(
      findMonthlyBills(rows, "new", [{ note: "INTERNET", amount: 99 }]),
    ).toEqual([]);
  });
});
