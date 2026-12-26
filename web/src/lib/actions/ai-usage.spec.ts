import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), query: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query } }));
import { getAiUsage } from "./ai-usage";

const row = {
  dailyLimit: 6,
  used: 4,
  inputTokens: 230,
  outputTokens: 40,
  now: new Date("2026-12-31T23:59:59Z"),
  locale: "en-IN",
  timezone: "Asia/Kolkata",
};

describe("AI usage summary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "account-id" } });
  });
  it("never queries usage without a session", async () => {
    mocks.auth.mockResolvedValue(null);
    expect(await getAiUsage()).toBeNull();
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("uses only the session owner and displays the next UTC reset in their timezone", async () => {
    mocks.query.mockResolvedValue([{ ...row, updateKeys: ["private"] }]);
    const usage = await getAiUsage();
    expect(mocks.query.mock.calls[0].slice(1)).toEqual(["account-id"]);
    expect(usage).toMatchObject({
      limit: 6,
      remaining: 2,
      used: 4,
      inputTokens: 230,
      outputTokens: 40,
      resetAt: "2027-01-01T00:00:00.000Z",
    });
    expect(usage?.resetLabel).toContain("5:30");
    expect(usage).not.toHaveProperty("updateKeys");
  });
  it.each([0, 2, 4])(
    "does not show negative credits after a limit change to %s",
    async (dailyLimit) => {
      mocks.query.mockResolvedValue([{ ...row, dailyLimit }]);
      expect(await getAiUsage()).toMatchObject({
        limit: dailyLimit,
        remaining: 0,
      });
    },
  );
  it("does not invent a limit if the bot has not published one", async () => {
    mocks.query.mockResolvedValue([]);
    expect(await getAiUsage()).toBeNull();
  });
});
