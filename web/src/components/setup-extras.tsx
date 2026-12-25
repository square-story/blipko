"use client";

import { localeForCurrency } from "@/lib/budget";
import { useState, useTransition } from "react";
import { FirstExpense } from "@/components/first-expense";
import type { BucketOverview } from "@/lib/actions/budget";
import { CheckCircle2, Send, Plus } from "lucide-react";
import {
  ImportWizard,
  type ImportState,
} from "@/app/dashboard/import/_components/import-wizard";
import { ConnectTelegram } from "@/components/connect-telegram";
import { ProductIcon } from "@/components/product-icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CategoryStat } from "@/lib/actions/categories";
import type { ImportReceiptView } from "@/lib/actions/import";
import type { IncomeCategoryOption } from "@/lib/actions/income";
import { markOnboardingComplete } from "@/lib/actions/onboarding";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

export function SetupExtras({
  categories,
  incomeCategories,
  currency,
  telegramConnected,
  initialReceipt,
  buckets,
  offerFirstExpense,
  trackedBalance,
}: {
  buckets: BucketOverview[];
  offerFirstExpense: boolean;
  trackedBalance: number | null;
  categories: CategoryStat[];
  incomeCategories: IncomeCategoryOption[];
  currency: string;
  telegramConnected: boolean;
  initialReceipt: ImportReceiptView | null;
}) {
  const [state, setState] = useState<ImportState>({
    step: "upload",
    pending: false,
  });
  const [logging, setLogging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [linked, setLinked] = useState(false);
  const [linking, setLinking] = useState(false);
  const [finishing, finish] = useTransition();
  const reviewing = state.step !== "upload";
  const busy = state.pending || finishing;

  function complete() {
    if (busy || reviewing) return;
    finish(async () => {
      const result = await markOnboardingComplete().catch(() => null);
      if (!result?.success)
        toast.error("Couldn’t finish setup. Please try again.");
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open || saving) return;
        if (logging) setLogging(false);
        else complete();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={cn(
          "max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto sm:max-w-md",
          reviewing && "p-2 sm:max-w-5xl sm:p-4",
        )}
      >
        {logging ? (
          <FirstExpense
            categories={categories}
            currency={currency}
            buckets={buckets}
            trackedBalance={trackedBalance}
            onSaving={setSaving}
            saving={saving}
            onBack={() => setLogging(false)}
          />
        ) : (
          <>
            <DialogHeader
              className={reviewing ? "sr-only" : "items-center sm:text-center"}
            >
              <ProductIcon
                name="plane"
                className="mb-1 size-16 drop-shadow-md"
              />
              <DialogTitle>Your budget is ready</DialogTitle>
              <DialogDescription>
                Choose where to start, or skip straight to your dashboard.
              </DialogDescription>
              {trackedBalance !== null && (
                <p className="text-sm font-medium">
                  Tracked balance <span data-money>{new Intl.NumberFormat(localeForCurrency(currency), {
                    currency, style:"currency", trailingZeroDisplay:"stripIfInteger",
                  }).format(trackedBalance)}</span>
                </p>
              )}
            </DialogHeader>
            <div className={linking ? "hidden" : "min-w-0"}>
              <ImportWizard
                categories={categories}
                incomeCategories={incomeCategories}
                currency={currency}
                onSetupChange={setState}
                initialReceipt={initialReceipt}
              />
            </div>
            {!reviewing && (
              <>
                {offerFirstExpense && !linking && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => setLogging(true)}
                  >
                    <Plus aria-hidden /> Log your first expense
                  </Button>
                )}
                {telegramConnected || linked ? (
                  <p className="flex items-center justify-center gap-2 text-sm">
                    <CheckCircle2 className="size-4 text-success-foreground" />{" "}
                    Telegram connected
                  </p>
                ) : linking ? (
                  <>
                    <ConnectTelegram
                      onConnected={() => {
                        setLinked(true);
                        setLinking(false);
                      }}
                    />
                    <Button variant="ghost" onClick={() => setLinking(false)}>
                      Back
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => setLinking(true)}
                  >
                    <Send aria-hidden /> Connect Telegram
                  </Button>
                )}
                <Button disabled={busy} onClick={complete}>
                  {finishing ? "Finishing…" : "Go to dashboard"}
                </Button>
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
