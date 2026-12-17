"use client";

import { useQueryState } from "nuqs";
import { analyticsParams } from "@/lib/analytics/search-params";
import type { CycleMeta } from "@/lib/actions/analytics";

export function CategoryCycleControl({
  cycles,
  selectedKey,
}: {
  cycles: CycleMeta[];
  selectedKey: string;
}) {
  const [, setCycle] = useQueryState(
    "categoryCycle",
    analyticsParams.categoryCycle.withOptions({ shallow: false }),
  );

  return (
    <label className="flex items-center gap-3 text-sm font-medium">
      Budget cycle
      <select
        aria-label="Category budget cycle"
        value={selectedKey}
        onChange={(event) => void setCycle(event.target.value)}
        className="h-9 rounded-md border bg-background px-3 text-sm"
      >
        {[...cycles].reverse().map((cycle) => (
          <option key={cycle.key} value={cycle.key}>
            {cycle.label}{cycle.isCurrent ? " (current)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
