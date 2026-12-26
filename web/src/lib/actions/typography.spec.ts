import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveTypography } from "./typography";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), update: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { update: mocks.update } },
}));

describe("dashboard typography", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "owner" } });
  });

  it("requires a signed-in account", async () => {
    mocks.auth.mockResolvedValue(null);
    await expect(saveTypography("openMono", true)).rejects.toThrow("Sign in");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("rejects unsupported sizes and mismatched types", async () => {
    await expect(saveTypography("dashboardFontSize", 50)).rejects.toThrow(
      "Invalid",
    );
    await expect(saveTypography("dashboardFontSize", true)).rejects.toThrow(
      "Invalid",
    );
    await expect(saveTypography("openMono", 1)).rejects.toThrow("Invalid");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("updates only the chosen preference of the signed-in user", async () => {
    await saveTypography("dashboardFontSize", 110);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "owner" },
      data: { dashboardFontSize: 110 },
      select: { id: true },
    });
  });
});
