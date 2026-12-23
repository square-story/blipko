"use client";

import { useQueryState } from "nuqs";
import { analyticsParams } from "@/lib/analytics/search-params";
import type { CycleMeta } from "@/lib/actions/analytics";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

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
      <Select value={selectedKey} onValueChange={(value) => void setCycle(value)}>
        <SelectTrigger aria-label="Category budget cycle" className="w-52"><SelectValue /></SelectTrigger>
        <SelectContent>
          {[...cycles].reverse().map((cycle) => (
          <SelectItem key={cycle.key} value={cycle.key}>
            {cycle.label}{cycle.isCurrent ? " (current)" : ""}
          </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}
