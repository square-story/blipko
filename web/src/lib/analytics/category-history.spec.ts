import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  budgetConfig: { findUnique: vi.fn() },
  expense: { findMany: vi.fn() },
  category: { findMany: vi.fn() },
}));

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: "owner" } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/actions/recurring", () => ({ getRecurringRules: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { getCategoryAnalytics } from "@/lib/actions/analytics";

describe("category history analytics", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));
    db.user.findUnique.mockResolvedValue({
      currency: "INR",
      locale: "en-IN",
      timezone: "Asia/Kolkata",
      payday: 1,
      monthlyIncome: 30000,
      createdAt: new Date("2026-09-15T00:00:00Z"),
    });
    db.budgetConfig.findUnique.mockResolvedValue(null);
    db.expense.findMany.mockResolvedValue([
      {
        amount: 100,
        categoryId: "food",
        date: new Date("2026-09-20T12:00:00Z"),
      },
      {
        amount: 250,
        categoryId: "food",
        date: new Date("2026-10-20T12:00:00Z"),
      },
    ]);
    db.category.findMany.mockResolvedValue([{ id: "food", name: "Food" }]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("queries the selected cycle and its predecessor using account timezone", async () => {
    const data = await getCategoryAnalytics("2026-10-01");
    expect(db.expense.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "owner",
          isDeleted: false,
          date: {
            gte: new Date("2026-08-31T18:30:00Z"),
            lt: new Date("2026-10-31T18:30:00Z"),
          },
        }),
      }),
    );
    expect(data.selectedCycle.key).toBe("2026-10-01");
    expect(data.selectedCycle.isCurrent).toBe(false);
    expect(data.breakdown[0]?.value).toBe(250);
    expect(data.movers[0]).toMatchObject({
      current: 250,
      previous: 100,
      delta: 150,
    });
    expect(data.breakdown[0]?.href).toContain(
      `from=${new Date("2026-09-30T18:30:00Z").getTime()}`,
    );
    expect(data.meta.cycles.map((cycle) => cycle.key)).toEqual([
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
  });

  it("rejects unavailable URL cycles by falling back to current account cycle", async () => {
    const data = await getCategoryAnalytics("2020-01-01");
    expect(data.selectedCycle.key).toBe("2026-12-01");
    expect(data.breakdown).toEqual([]);
  });
});
