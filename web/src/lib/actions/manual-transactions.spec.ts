import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  category: { findFirst: vi.fn() },
  incomeCategory: { findFirst: vi.fn() },
  expense: { create: vi.fn(), update: vi.fn() },
  income: { create: vi.fn() },
  box: { findFirst: vi.fn() },
  boxEntry: { create: vi.fn() },
  revalidate: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    ...mocks,
    $transaction: async (callback: (tx: typeof mocks) => Promise<unknown>) =>
      callback(mocks),
  },
}));
vi.mock("@/lib/category-memory", () => ({ rememberCategoryChoice: vi.fn() }));
import { createExpense } from "./expenses";
import { createIncome } from "./income";

const date = new Date("2026-12-17T12:00:00Z");
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "user-a" } });
  mocks.expense.create.mockResolvedValue({ id: "expense-a" });
  mocks.income.create.mockResolvedValue({ id: "income-a" });
  mocks.box.findFirst.mockResolvedValue(null);
});

describe("manual transactions", () => {
  it("requires authentication before writing either kind", async () => {
    mocks.auth.mockResolvedValue(null);
    expect(
      await createExpense({ amount: 20, date, bucket: "NEEDS" }),
    ).toMatchObject({ success: false });
    expect(await createIncome({ amount: 20, date })).toMatchObject({
      success: false,
    });
    expect(mocks.expense.create).not.toHaveBeenCalled();
    expect(mocks.income.create).not.toHaveBeenCalled();
  });

  it("rejects nonpositive, excessive, and sub-paisa expenses before persistence", async () => {
    for (const amount of [0, -1, 100_000_000, 0.001]) {
      expect(
        await createExpense({ amount, date, bucket: "NEEDS" }),
      ).toMatchObject({ success: false });
    }
    expect(mocks.expense.create).not.toHaveBeenCalled();
  });

  it("does not accept another user's category or a category group", async () => {
    mocks.category.findFirst.mockResolvedValue(null);
    expect(
      await createExpense({
        amount: 20,
        date,
        bucket: "NEEDS",
        categoryId: "foreign",
      }),
    ).toMatchObject({ success: false });
    expect(mocks.category.findFirst).toHaveBeenCalledWith({
      where: { id: "foreign", userId: "user-a", isGroup: false },
    });
    expect(mocks.expense.create).not.toHaveBeenCalled();
  });

  it("takes the category bucket and refreshes budget surfaces", async () => {
    mocks.category.findFirst.mockResolvedValue({ id: "food", bucket: "WANTS" });
    expect(
      await createExpense({
        amount: 20.5,
        date,
        bucket: "NEEDS",
        categoryId: "food",
        note: "chai",
      }),
    ).toMatchObject({ success: true });
    expect(mocks.expense.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-a",
        amount: 20.5,
        bucket: "WANTS",
        categoryId: "food",
        confidence: 1,
      }),
    });
    expect(mocks.revalidate).toHaveBeenCalledWith("/dashboard/analytics");
  });

  it("routes linked-category spending into the box once", async () => {
    mocks.category.findFirst.mockResolvedValue({ id: "food", bucket: "NEEDS" });
    mocks.box.findFirst.mockResolvedValue({ id: "box-a", name: "House fund" });
    expect(
      await createExpense({
        amount: 20,
        date,
        bucket: "NEEDS",
        categoryId: "food",
      }),
    ).toMatchObject({ success: true, movedToBox: "House fund" });
    expect(mocks.boxEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sourceExpenseId: "expense-a",
        boxId: "box-a",
        userId: "user-a",
        direction: "OUT",
        amount: 20,
      }),
    });
    expect(mocks.expense.update).toHaveBeenCalledWith({
      where: { id: "expense-a" },
      data: expect.objectContaining({ isDeleted: true }),
    });
  });

  it("allows system income categories while rejecting inaccessible ones", async () => {
    mocks.incomeCategory.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "salary" });
    expect(
      await createIncome({ amount: 500, date, categoryId: "foreign" }),
    ).toMatchObject({ success: false });
    expect(mocks.income.create).not.toHaveBeenCalled();
    expect(
      await createIncome({ amount: 500, date, categoryId: "salary" }),
    ).toMatchObject({ success: true });
    expect(mocks.incomeCategory.findFirst).toHaveBeenLastCalledWith({
      where: { id: "salary", OR: [{ userId: null }, { userId: "user-a" }] },
    });
    expect(mocks.revalidate).toHaveBeenCalledWith(
      "/dashboard/categories/income",
    );
  });

  it("rejects sub-paisa income and invalid dates", async () => {
    expect(await createIncome({ amount: 0.001, date })).toMatchObject({
      success: false,
    });
    expect(
      await createIncome({ amount: 20, date: new Date("invalid") }),
    ).toMatchObject({ success: false });
    expect(mocks.income.create).not.toHaveBeenCalled();
  });
});
