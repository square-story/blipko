import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  expenses: vi.fn(),
  income: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    expense: { findMany: mocks.expenses },
    income: { findMany: mocks.income },
  },
}));
import { searchTransactions } from "./search";

describe("transaction search privacy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "owner" } });
    mocks.expenses.mockResolvedValue([]);
    mocks.income.mockResolvedValue([]);
  });
  it("does not query financial data without a session", async () => {
    mocks.auth.mockResolvedValue(null);
    expect(await searchTransactions("groceries")).toEqual([]);
    expect(mocks.expenses).not.toHaveBeenCalled();
    expect(mocks.income).not.toHaveBeenCalled();
  });
  it("scopes both result sets to the current owner and excludes deleted rows", async () => {
    mocks.expenses.mockResolvedValue([{ id: "e1", note: "tea & cake" }]);
    const results = await searchTransactions(" tea & cake ");
    for (const query of [mocks.expenses, mocks.income]) {
      expect(query).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId: "owner", isDeleted: false }),
          take: 5,
        }),
      );
    }
    expect(results[0].href).toBe(
      "/dashboard/transactions?type=expense&search=tea%20%26%20cake",
    );
  });
});
