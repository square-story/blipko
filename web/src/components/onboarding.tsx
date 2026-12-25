"use client";

import { SetupDemo } from "@/components/setup-demo";
import { ProductIcon, type ProductIconName } from "@/components/product-icon";
import { ArrowRightIcon, CheckIcon, ChevronDown } from "lucide-react";
import { useState } from "react";
import { toast } from "@/lib/toast";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BUCKETS,
  BUCKET_META,
  CURRENCIES,
  PLAN_OPTIONS,
  DOSAGES,
  bucketBudget,
  bucketPct,
  formatMoney,
  localeForCurrency,
  type NotificationDosage,
} from "@/lib/budget";
import {
  submitOnboarding,
  type OnboardingGroup,
} from "@/lib/actions/onboarding";
import { playSound } from "@/lib/sound";

const stepIcons = [
  ["house", "rupee", "piggyBank"],
  ["chai", "auto", "biryani"],
  ["bag", "piggyBank", "rupee"],
] as const satisfies readonly ProductIconName[][];
const TOTAL_STEPS = stepIcons.length;
const bucketIcons = {
  NEEDS: "house",
  WANTS: "bag",
  SAVINGS: "piggyBank",
} as const;

export default function Onboarding({
  taxonomy,
  initialCurrency,
  restarting,
}: {
  initialCurrency: string;
  restarting: boolean;
  taxonomy: OnboardingGroup[];
}) {
  const [step, setStep] = useState(1);
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(true);

  // Step 1
  const [opening, setOpening] = useState("");
  const [income, setIncome] = useState("");
  const [currency, setCurrency] = useState(initialCurrency);
  const [demo, setDemo] = useState(false);
  const [plan, setPlan] = useState<(typeof PLAN_OPTIONS)[number]>(
    PLAN_OPTIONS[0],
  );
  const [goal, setGoal] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [payday, setPayday] = useState("1");
  // Step 2 — selected leaf names + which group cards are expanded.
  // Starts EMPTY on purpose. Pre-checking the "default" groups handed every new
  // user ~21 categories they never asked for; the step suggests now, and the bot
  // creates the rest from real spending.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Step 3
  const [dosage, setDosage] = useState<NotificationDosage>("OFF");

  const [saving, setSaving] = useState(false);

  const incomeNum = Number(income.replace(/,/g, ""));
  const incomeValid =
    income.trim() !== "" &&
    incomeNum >= 0 &&
    incomeNum <= 1_000_000_000 &&
    /^\d*(\.\d{0,2})?$/.test(income);
  const { split } = plan;
  const monthlySaving = bucketBudget(incomeNum, split, "SAVINGS");
  const deposits = monthlySaving > 0 ? Math.ceil(Number(target) / monthlySaving) : null;
  const goalValid =
    !goal ||
    (!!name.trim() &&
      Number(target) > 0 &&
      Number(target) <= 1_000_000_000 &&
      /^\d*(\.\d{0,2})?$/.test(target));
  const openingValid = opening === "" || (/^\d+(\.\d{1,2})?$/.test(opening) && Number(opening) <= 1_000_000_000);
  const ready = incomeValid && goalValid && openingValid;
  const locale = localeForCurrency(currency);

  const selectedCount = (leaves: { name: string }[]) =>
    leaves.filter((l) => selected.has(l.name)).length;

  const toggleLeaf = (name: string) => {
    playSound("tick");
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // Expand/collapse a group's chips. Expanding used to auto-select every leaf
  // in the group — the opposite of suggesting. Now it only expands; picking is
  // always an explicit act, via the chips or the header checkbox.
  const toggleGroup = (key: string) => {
    playSound("tick");
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // The header checkbox: all-on → clear the group, otherwise select all of it.
  // Without this, opting into a group means tapping every chip by hand.
  const toggleGroupSelection = (leafNames: string[]) => {
    playSound("tick");
    setSelected((prev) => {
      const next = new Set(prev);
      if (leafNames.every((n) => next.has(n))) {
        for (const n of leafNames) next.delete(n);
      } else {
        for (const n of leafNames) next.add(n);
      }
      return next;
    });
  };

  const saveAndContinue = async (quick = false) => {
    if (!ready || saving) return;
    setSaving(true);
    try {
      const res = await submitOnboarding({
        monthlyIncome: incomeNum,
        openingBalance: opening === "" ? undefined : Number(opening),
        plan: plan.id,
        goal: goal ? { name, targetAmount: Number(target) } : undefined,
        currency,
        payday: Number(payday),
        timezone: restarting
          ? undefined
          : Intl.DateTimeFormat().resolvedOptions().timeZone,
        notificationDosage: quick ? "OFF" : dosage,
        leafNames: quick ? [] : [...selected],
      });
      if (res.success) {
        playSound("celebrate");
      } else {
        toast.error(
          res.message ?? "Couldn’t save your setup. Please try again.",
        );
      }
    } catch {
      toast.error("Couldn’t save your setup. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (demo) setDemo(false);
        else if (!saving) setOpen(value);
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] grid-cols-1 gap-0 overflow-y-auto p-0 sm:max-w-[440px]"
        showCloseButton={false}
      >
        {demo ? (
          <SetupDemo
            currency={currency}
            split={split}
            onBack={() => setDemo(false)}
          />
        ) : (
          <>
            <div
              key={step}
              aria-hidden
              className={cn(
                "flex items-center justify-center bg-linear-to-b from-success/70 to-transparent py-3 sm:py-5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300",
                goal &&
                  step === 1 &&
                  "py-2 sm:py-2 [&>span]:size-10 [&>span:nth-child(2)]:size-14",
              )}
            >
              {stepIcons[step - 1].map((icon, index) => (
                <ProductIcon
                  key={icon}
                  name={icon}
                  className={cn(
                    "drop-shadow-md",
                    index === 1
                      ? "relative z-10 -mx-2 size-20 sm:size-24"
                      : "size-14 first:-rotate-12 last:rotate-12 sm:size-16",
                  )}
                />
              ))}
            </div>

            <div className="flex flex-col gap-4 px-5 pt-2 pb-5 sm:gap-5 sm:px-6 sm:pt-3 sm:pb-6">
              {/* Step 1 — income */}
              {step === 1 && (
                <>
                  <DialogHeader>
                    <DialogTitle>Set your monthly budget</DialogTitle>
                    <DialogDescription>
                      Enter your take-home pay or{" "}
                      <button
                        type="button"
                        className="font-medium text-foreground underline underline-offset-4"
                        disabled={saving}
                        onClick={() => setDemo(true)}
                      >
                        explore a sample dashboard
                      </button>
                      .
                    </DialogDescription>
                  </DialogHeader>
                  <label htmlFor="setup-income" className="text-sm font-medium">Expected monthly income</label>
                  <div className="flex gap-2">
                    <Input
                      id="setup-income"
                      aria-label="Monthly take-home income"
                      disabled={saving}
                      autoFocus
                      type="number"
                      min={0}
                      inputMode="decimal"
                      step="0.01"
                      max={1000000000}
                      placeholder="50000"
                      value={income}
                      onChange={(e) => setIncome(e.target.value)}
                      className="text-lg"
                    />
                    <Select
                      disabled={saving}
                      value={currency}
                      onValueChange={setCurrency}
                    >
                      <SelectTrigger aria-label="Currency" className="w-28">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCIES.map((c) => (
                          <SelectItem key={c.value} value={c.value}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col items-start gap-1">
                    <Button type="button" variant="link" disabled={saving} onClick={() => setIncome("0")}>
                      I don’t have a fixed income
                    </Button>
                    {incomeValid && incomeNum === 0 && (
                      <p role="status" className="text-sm text-muted-foreground">
                        Your budget grows as you log earnings. Add income whenever you get paid.
                      </p>
                    )}
                  </div>
                  {income && !incomeValid && (
                    <p role="alert" className="text-sm text-destructive">
                      Enter zero or an amount up to 1,000,000,000 with at most
                      two decimal places.
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>Payday</span>
                    <Select
                      disabled={saving}
                      value={payday}
                      onValueChange={setPayday}
                    >
                      <SelectTrigger aria-label="Budget start day">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 28 }, (_, i) => (
                          <SelectItem key={i} value={String(i + 1)}>
                            Day {i + 1} each month
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="opening" className="text-sm font-medium">Current bank balance ({currency}) · optional</label>
                    <Input id="opening" inputMode="decimal" placeholder="0.00" value={opening} disabled={saving}
                      aria-invalid={!openingValid} aria-describedby="opening-note"
                      onChange={e => setOpening(e.target.value)} />
                    <p id="opening-note" className="text-xs text-muted-foreground">
                      {openingValid ? "Enter what you have now. Only later transactions change this balance. It won’t increase your income or budget." : "Enter 0 to 1,000,000,000 with up to two decimal places."}
                    </p>
                  </div>
                  {incomeValid && (
                    <div className="space-y-3 rounded-xl bg-muted/60 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">Budget focus</span>
                        <Select
                          disabled={saving}
                          value={plan.id}
                          onValueChange={(id) =>
                            setPlan(PLAN_OPTIONS.find((p) => p.id === id)!)
                          }
                        >
                          <SelectTrigger
                            aria-label="Budget focus"
                            className="bg-background"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PLAN_OPTIONS.map((option) => (
                              <SelectItem key={option.id} value={option.id}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div aria-live="polite" className="space-y-1.5">
                        {BUCKETS.map((b) => (
                          <div key={b} className="flex items-center gap-2">
                            <ProductIcon
                              name={bucketIcons[b]}
                              className="size-5"
                            />
                            {BUCKET_META[b].label}
                            <span className="text-xs text-muted-foreground">
                              {bucketPct(split, b)}%
                            </span>
                            <strong className="ml-auto tabular-nums" data-money>
                              {formatMoney(
                                bucketBudget(incomeNum, split, b),
                                currency,
                                locale,
                              )}
                            </strong>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        aria-expanded={goal}
                        disabled={saving}
                        className="flex w-full items-center gap-2 border-t pt-2 text-left font-medium"
                        onClick={() => setGoal(!goal)}
                      >
                        {goal ? "Remove savings goal" : "Add a savings goal"}
                        <ChevronDown
                          className={cn("ml-auto size-4", goal && "rotate-180")}
                          aria-hidden
                        />
                      </button>
                      {goal && (
                        <>
                          <label className="grid gap-1 text-xs font-medium">
                            Goal name
                            <Input
                              placeholder="Emergency fund"
                              className="bg-background"
                              maxLength={50}
                              value={name}
                              disabled={saving}
                              onChange={(e) => setName(e.target.value)}
                            />
                          </label>
                          <label className="grid gap-1 text-xs font-medium">
                            Savings target ({currency})
                            <Input
                              placeholder="60000"
                              className="bg-background"
                              type="number"
                              inputMode="decimal"
                              min="0.01"
                              step="0.01"
                              max={1000000000}
                              disabled={saving}
                              value={target}
                              onChange={(e) => setTarget(e.target.value)}
                            />
                          </label>
                          <p className="text-xs text-muted-foreground">
                            {goalValid && deposits === null
                              ? "Add money whenever you earn it. "
                              : goalValid
                              ? `${deposits} monthly ${deposits === 1 ? "deposit" : "deposits"} if you put all your savings here. `
                              : "Enter a name and a positive target up to 1,000,000,000 with at most two decimals. "}
                            Your box starts empty. You decide when to add money.
                          </p>
                        </>
                      )}
                    </div>
                  )}
                  <p className="text-sm text-muted-foreground">
                    Quick setup leaves reminders off. Choose Customize to pick
                    categories and reminders.
                  </p>
                </>
              )}

              {/* Step 2 — category groups */}
              {step === 2 && (
                <>
                  <DialogHeader>
                    <DialogTitle>What do you spend on?</DialogTitle>
                    <DialogDescription>
                      Pick categories now or skip this step. Blipko can add them
                      as you log expenses.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="-mx-1 max-h-[clamp(10rem,calc(100dvh-22.5rem),20rem)] space-y-2 overflow-y-auto px-1">
                    {taxonomy.map((g) => {
                      const leafNames = g.children.map((c) => c.name);
                      const count = selectedCount(g.children);
                      const isExpanded = expanded.has(g.key);
                      return (
                        <div
                          key={g.key}
                          className={cn(
                            "rounded-lg border transition-colors",
                            count > 0 ? "border-primary/60" : "border-border",
                          )}
                        >
                          <div className="flex w-full items-center gap-2 p-3 text-sm">
                            <button
                              type="button"
                              onClick={() => toggleGroupSelection(leafNames)}
                              aria-label={`Select all in ${g.name}`}
                              aria-pressed={count === leafNames.length}
                              className={cn(
                                "flex size-4 shrink-0 items-center justify-center rounded-sm border",
                                count > 0
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-input",
                              )}
                            >
                              {count > 0 && <CheckIcon className="size-3" />}
                            </button>
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => toggleGroup(g.key)}
                              className="flex flex-1 items-center gap-2 text-left"
                            >
                              <span className="flex-1 font-medium">
                                {g.name}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {count}/{leafNames.length}
                              </span>
                              <ChevronDown
                                className={cn(
                                  "size-4 text-muted-foreground transition-transform",
                                  isExpanded && "rotate-180",
                                )}
                              />
                            </button>
                          </div>
                          <AnimatePresence initial={false}>
                            {isExpanded && (
                              <motion.div
                                key="chips"
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.2 }}
                                className="overflow-hidden"
                              >
                                <div className="flex flex-wrap gap-1.5 px-3 pb-3">
                                  {g.children.map((c, i) => {
                                    const on = selected.has(c.name);
                                    return (
                                      <motion.button
                                        key={c.name}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => toggleLeaf(c.name)}
                                        initial={
                                          reduce
                                            ? { opacity: 0 }
                                            : { opacity: 0, scale: 0.85, y: 4 }
                                        }
                                        animate={
                                          reduce
                                            ? { opacity: 1 }
                                            : { opacity: 1, scale: 1, y: 0 }
                                        }
                                        transition={
                                          reduce
                                            ? { duration: 0.2 }
                                            : { delay: i * 0.03 }
                                        }
                                        className={cn(
                                          "rounded-full border px-2.5 py-1 text-xs transition-colors",
                                          on
                                            ? "border-primary bg-primary/10 text-primary"
                                            : "border-input text-muted-foreground hover:bg-muted/50",
                                        )}
                                      >
                                        {on && (
                                          <CheckIcon className="mr-1 inline size-3" />
                                        )}
                                        {c.name}
                                      </motion.button>
                                    );
                                  })}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Step 3 — reminder dosage */}
              {step === 3 && (
                <>
                  <DialogHeader>
                    <DialogTitle>Choose Telegram reminders</DialogTitle>
                    <DialogDescription>
                      You can connect Telegram next or change this later in
                      Settings.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-2">
                    {DOSAGES.map((dose) => {
                      const selected = dosage === dose.value;
                      return (
                        <button
                          key={dose.value}
                          aria-pressed={selected}
                          type="button"
                          onClick={() => {
                            playSound("tick");
                            setDosage(dose.value);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm transition-colors",
                            selected
                              ? "border-primary bg-primary/5"
                              : "border-border hover:bg-muted/50",
                          )}
                        >
                          <span>
                            <span className="font-medium">{dose.label}</span>
                            <span className="ml-2 text-xs text-muted-foreground">
                              {dose.hint}
                            </span>
                          </span>
                          {selected && (
                            <CheckIcon className="size-4 text-primary" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                {step > 1 && (
                  <span
                    className="text-xs text-muted-foreground"
                    aria-live="polite"
                  >
                    {step} of {TOTAL_STEPS}
                  </span>
                )}
                <DialogFooter className="ml-auto flex-row flex-wrap justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving || (step === 1 && !ready)}
                    onClick={() => setStep(step === 1 ? 2 : step - 1)}
                  >
                    {step === 1 ? "Customize" : "Back"}
                  </Button>
                  <Button
                    type="button"
                    disabled={!ready || saving}
                    onClick={() =>
                      step === 2 ? setStep(3) : void saveAndContinue(step === 1)
                    }
                  >
                    {saving
                      ? "Saving…"
                      : step === 1
                        ? "Quick setup"
                        : step === 2
                          ? selected.size
                            ? "Next"
                            : "Skip"
                          : "Save budget"}
                    {!saving && (
                      <ArrowRightIcon data-icon="inline-end" aria-hidden />
                    )}
                  </Button>
                </DialogFooter>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
