"use client";

import { useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { BudgetGauge } from "@/components/analytics/charts/budget-gauge";
import { ProductIcon } from "@/components/product-icon";
import { Button } from "@/components/ui/button";
import {
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  BUCKETS,
  BUCKET_META,
  bucketBudget,
  formatMoney,
  localeForCurrency,
  pctSpent,
  type BudgetSplit,
} from "@/lib/budget";
import { toneForBucket } from "@/lib/chart-palette";

const samples = {
  NEEDS: [
    ["Rent", "house", 16000],
    ["Auto ride", "auto", 120],
  ],
  WANTS: [
    ["Shopping", "bag", 3200],
    ["Biryani", "biryani", 250],
  ],
  SAVINGS: [["Emergency fund", "piggyBank", 6000]],
} as const;

export function SetupDemo({
  currency,
  split,
  onBack,
}: {
  currency: string;
  split: BudgetSplit;
  onBack: () => void;
}) {
  const [selected, setSelected] = useState<keyof typeof samples>("WANTS");
  const [added, setAdded] = useState(false);
  const scale = currency === "INR" ? 1 : 0.1;
  const money = (value: number) =>
    formatMoney(value * scale, currency, localeForCurrency(currency));
  const entries = (key: keyof typeof samples) =>
    key === "WANTS" && added
      ? [["Chai", "chai", 50] as const, ...samples.WANTS]
      : samples[key];
  const buckets = BUCKETS.map((bucket) => {
    const spent = entries(bucket).reduce((sum, [, , value]) => sum + value, 0);
    const budget = bucketBudget(50000, split, bucket);
    return { bucket, spent, budget, pct: pctSpent(spent, budget) };
  });
  const active = buckets.find((b) => b.bucket === selected)!;
  const total = buckets.reduce((sum, b) => sum + b.spent, 0);

  return (
    <div className="space-y-5 p-5 sm:p-6">
      <DialogHeader>
        <DialogTitle>Sample dashboard</DialogTitle>
        <DialogDescription>
          Try a sample expense. Nothing here is saved to your account.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
        {[
          ["Income", money(50000)],
          ["Spent", money(total)],
          ["Balance", money(50000 - total)],
        ].map(([label, value]) => (
          <div key={label}>
            {label}
            <strong className="mt-1 block text-base text-foreground">
              {value}
            </strong>
          </div>
        ))}
      </div>
      <div
        className="grid grid-cols-3 gap-1.5"
        role="group"
        aria-label="Explore a budget bucket"
      >
        {buckets.map(({ bucket, pct }) => (
          <button
            key={bucket}
            type="button"
            aria-pressed={selected === bucket}
            onClick={() => setSelected(bucket)}
            className="flex flex-col items-center rounded-xl border py-3 text-sm font-medium hover:bg-muted/50 aria-pressed:border-primary aria-pressed:bg-muted/60"
          >
            {BUCKET_META[bucket].label}
            <BudgetGauge
              size={68}
              pct={pct}
              tone={toneForBucket(bucket, pct)}
              ariaLabel={BUCKET_META[bucket].label + " used"}
            />
            <span className="-mt-2 text-xs">{pct}%</span>
          </button>
        ))}
      </div>
      <div aria-live="polite" className="space-y-2 text-sm">
        <p className="text-muted-foreground">
          {BUCKET_META[selected].label} · {money(active.spent)} of{" "}
          {money(active.budget)}
        </p>
        {entries(selected).map(([label, icon, value]) => (
          <div key={label} className="flex items-center gap-2">
            <ProductIcon name={icon} className="size-7" />
            {label}
            <span className="ml-auto font-medium">{money(value)}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-2">
        <Button
          variant="outline"
          onClick={() => {
            setSelected("WANTS");
            setAdded(!added);
          }}
        >
          {!added && <Plus aria-hidden />}
          {added ? "Undo sample expense" : `Add sample chai · ${money(50)}`}
        </Button>
        <Button onClick={onBack}>
          <ArrowLeft aria-hidden />
          Back to setup
        </Button>
      </div>
    </div>
  );
}
