import { describe, expect, it } from "vitest";
import { selectCategoryCycle } from "./cycle-selection";

describe("category cycle selection", () => {
  const cycles = [{ key: "2026-09-01" }, { key: "2026-10-01" }];

  it("selects a historical account cycle from URL state", () => {
    expect(selectCategoryCycle(cycles, "2026-09-01")).toBe(cycles[0]);
  });

  it("defaults missing and unavailable cycles to the current cycle", () => {
    expect(selectCategoryCycle(cycles)).toBe(cycles[1]);
    expect(selectCategoryCycle(cycles, "2020-01-01")).toBe(cycles[1]);
  });
});
