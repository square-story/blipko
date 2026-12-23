// What the money went on, and what changed since last cycle.

import { getCategoryAnalytics } from "@/lib/actions/analytics";
import { ChartCard } from "@/components/analytics/chart-card";
import { CategoryDonutChart } from "@/components/analytics/charts/category-donut-chart";
import { CategoryMoversChart } from "@/components/analytics/charts/category-movers-chart";
import { CategoryCycleControl } from "@/components/analytics/category-cycle-control";
import { expensesHref } from "@/lib/analytics/drilldown";

export async function CategoriesTab({ cycleKey }: { cycleKey?: string }) {
  const {
    meta,
    selectedCycle: cycle,
    breakdown,
    movers,
    hasPreviousCycle,
    insights,
  } = await getCategoryAnalytics(cycleKey);

  const hasUncategorized = breakdown.some((b) => b.href === null);

  return (
    <>
      <CategoryCycleControl cycles={meta.cycles} selectedKey={cycle.key} />
      <ChartCard
        title="Where the money went"
        description={`${cycle.label}, by category`}
        insight={insights.breakdown}
        isEmpty={breakdown.length === 0}
        emptyLabel="No spend recorded in this cycle."
        aspect="1 / 1"
        drill={
          cycle
            ? {
                href: expensesHref({ from: cycle.start, to: cycle.end }),
                label: "See selected cycle's transactions",
              }
            : undefined
        }
      >
        <CategoryDonutChart
          data={breakdown}
          currency={meta.currency}
          locale={meta.locale}
        />
      </ChartCard>

      <ChartCard
        title="Biggest changes"
        description="How each category compares with the cycle before"
        insight={insights.movers}
        isEmpty={movers.length === 0}
        aspect="3 / 2"
        emptyLabel={
          hasPreviousCycle
            ? "Nothing moved much compared with the preceding cycle."
            : "Needs a full previous cycle to compare against — check back next cycle."
        }
      >
        <CategoryMoversChart
          data={movers}
          currency={meta.currency}
          locale={meta.locale}
        />
      </ChartCard>

      {hasUncategorized && (
        <p className="text-sm text-muted-foreground">
          Uncategorised spending has no category to filter by, so it is shown but
          not clickable. It is normal early on, before the bot has learnt what
          you spend on — and it also appears when a category is deleted, since
          its past expenses stay but lose their label.
        </p>
      )}
    </>
  );
}
