import { beforeEach, expect, describe, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), transaction: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: mocks.transaction },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("Denied");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { changeAccount, changeSettings } from "./actions";

describe("owner checks on direct admin actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("ADMIN_USER_ID", "owner");
    mocks.auth.mockResolvedValue({ user: { id: "owner" } });
  });
  it.each([null, { user: { id: "someone-else", isAdmin: true } }])(
    "denies non-owner access",
    async (session) => {
      mocks.auth.mockResolvedValue(session);
      for (const submit of [changeSettings, changeAccount]) {
        await expect(submit(new FormData())).rejects.toThrow("Denied");
      }
      expect(mocks.transaction).not.toHaveBeenCalled();
    },
  );
  it("fails closed without an owner ID", async () => {
    vi.stubEnv("ADMIN_USER_ID", "");
    await expect(changeAccount(new FormData())).rejects.toThrow("Denied");
  });
  it("rejects self-suspension and out-of-range credits", async () => {
    const form = new FormData();
    form.set("targetId", "owner");
    form.set("reason", "Support");
    form.set("action", "suspend");
    expect(await changeAccount(form)).toContain("cannot suspend");
    form.set("action", "allowance");
    form.set("limit", "10001");
    expect(await changeAccount(form)).toContain("10,000");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
