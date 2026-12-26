"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { CategoryCombobox } from "@/components/category-combobox";
import { ProductIcon } from "@/components/product-icon";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BUCKET_META, localeForCurrency } from "@/lib/budget";
import type { CategoryStat } from "@/lib/actions/categories";
import type { BucketOverview } from "@/lib/actions/budget";
import { createExpense } from "@/lib/actions/expenses";
import { toast } from "@/lib/toast";

const ideas = [
  { name: "Chai", icon: "chai", bucket: "WANTS" },
  { name: "Auto ride", icon: "auto", bucket: "NEEDS" },
  { name: "Biryani", icon: "biryani", bucket: "WANTS" },
] as const;

export function FirstExpense({
  currency,
  categories,
  buckets,
  trackedBalance,
  onBack,
  onSaving,
  saving,
}: {
  currency: string;
  categories: CategoryStat[];
  buckets: BucketOverview[];
  trackedBalance: number | null;
  onBack: () => void;
  onSaving: (value: boolean) => void;
  saving: boolean;
}) {
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<CategoryStat | null>(null);
  const [bucket, setBucket] = useState<BucketOverview["bucket"]>("WANTS");
  const selected = buckets.find(
    (b) => b.bucket === (category?.bucket ?? bucket),
  )!;
  const valid =
    Number(amount) > 0 &&
    Number(amount) <= 99_999_999.99 &&
    /^\d*(\.\d{0,2})?$/.test(amount);
  const remaining = selected.remaining - Number(amount);
  const money = new Intl.NumberFormat(localeForCurrency(currency), {
    style: "currency",
    currency,
    trailingZeroDisplay: "stripIfInteger",
  });
  const label = BUCKET_META[selected.bucket].label;

  async function save() {
    if (!valid || !note.trim() || saving) return;
    onSaving(true);
    try {
      const result = await createExpense({
        note,
        amount: Number(amount),
        bucket: selected.bucket,
        categoryId: category?.id,
        date: new Date(),
      });
      if (!result.success) {
        toast.error(result.message ?? "Couldn’t save your expense.");
        return;
      }
      toast.success(
        "movedToBox" in result && result.movedToBox
          ? `Expense saved to ${result.movedToBox}`
          : `Expense saved to ${label}`,
      );
      onBack();
    } catch {
      toast.error(
        "Couldn’t confirm the expense. Check Transactions before retrying.",
      );
    } finally {
      onSaving(false);
    }
  }

  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>Log your first expense</DialogTitle>
        <DialogDescription>
          Pick a shortcut or enter a purchase you made today.
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-3 gap-2">
        {ideas.map((idea) => (
          <Button
            key={idea.name}
            type="button"
            disabled={saving}
            variant="outline"
            className="h-auto flex-col px-1 py-2 text-xs"
            onClick={() => {
              setNote(idea.name);
              setCategory(null);
              setBucket(idea.bucket);
            }}
          >
            <ProductIcon name={idea.icon} className="size-10" />
            {idea.name}
          </Button>
        ))}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="first-purchase">What did you buy?</Label>
        <Input
          id="first-purchase"
          disabled={saving}
          required
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={100}
          placeholder="Chai"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="first-amount">Amount ({currency})</Label>
        <Input
          id="first-amount"
          required
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          max="99999999.99"
          disabled={saving}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
        />
        {amount && !valid && (
          <p role="alert" className="text-xs text-destructive">
            Enter a positive amount up to 99,999,999.99 with at most two
            decimals.
          </p>
        )}
      </div>
      <CategoryCombobox
        categories={categories.filter((c) => !c.isGroup)}
        disabled={saving}
        value={category?.id}
        onChange={(_, choice) => setCategory(choice)}
        placeholder="Category (optional)"
        triggerClassName="w-full min-w-0"
      />
      {!category && (
        <div
          role="group"
          aria-label="Choose a budget bucket"
          className="grid grid-cols-3 gap-2"
        >
          {buckets.map((b) => (
            <Button
              type="button"
              disabled={saving}
              aria-pressed={bucket === b.bucket}
              key={b.bucket}
              size="sm"
              variant={bucket === b.bucket ? "default" : "outline"}
              onClick={() => setBucket(b.bucket)}
            >
              {BUCKET_META[b.bucket].label}
            </Button>
          ))}
        </div>
      )}
      <p aria-live="polite" className="rounded-lg bg-muted/60 p-3 text-sm">
        {valid ? (
          <>
            <span data-money>{money.format(Math.abs(remaining))}</span>{" "}
            {selected.bucket === "SAVINGS"
              ? remaining > 0
                ? "to reach your savings goal"
                : "above your savings goal"
              : remaining >= 0
                ? `left in ${label}`
                : `over your ${label} budget`}{" "}
            after this entry.
          </>
        ) : (
          `This will count toward ${label} in your current budget.`
        )}
      </p>
      {trackedBalance !== null && valid && (
        <p aria-live="polite" className="text-sm">
          Balance after this purchase <strong data-money>{money.format(trackedBalance - Number(amount))}</strong>
        </p>
      )}
      <div className="flex justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={saving}
          onClick={onBack}
        >
          <ArrowLeft aria-hidden />
          Back
        </Button>
        <Button disabled={saving || !note.trim() || !valid} type="submit">
          {saving ? "Saving…" : "Save expense"}
        </Button>
      </div>
    </form>
  );
}
