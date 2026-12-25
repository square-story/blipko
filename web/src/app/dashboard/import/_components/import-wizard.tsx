"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Upload } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CategoryCombobox } from "@/components/category-combobox";
import type { CategoryStat } from "@/lib/actions/categories";
import type { IncomeCategoryOption } from "@/lib/actions/income";
import {
  type ImportReceiptView,
  commitImport,
  confirmMonthlyBill,
  previewImport,
  undoImport,
} from "@/lib/actions/import";
import type { MonthlyBill } from "@/lib/import/monthly-bills";
import { parseCsv } from "@/lib/import/csv";
import {
  type Mapping,
  type StatementTxn,
  detectColumns,
  suggestedCategoryId,
  toTransactions,
} from "@/lib/import/statement";
import { BUCKETS, BUCKET_META, INCOME_FALLBACK_CATEGORY, localeForCurrency } from "@/lib/budget";
import { toast } from "@/lib/toast";

const MAX_ROWS = 1000;

interface Item {
  txn: StatementTxn;
  duplicate: boolean;
  include: boolean;
  categoryId: string | null;
  incomeCategoryId: string | null;
}

// Manual column mapping, only when the header can't be recognised.
type ManualMap = { date?: number; description?: number; debit?: number; credit?: number };

export type ImportState = { step: "upload" | "mapping" | "review"; pending: boolean };

export function ImportWizard({
  categories,
  incomeCategories,
  initialReceipt = null,
  currency,
  onSetupChange,
}: {
  currency: string;
  onSetupChange?: (state: ImportState) => void;
  initialReceipt?: ImportReceiptView | null;
  categories: CategoryStat[];
  incomeCategories: IncomeCategoryOption[];
}) {
  const [dragging, setDragging] = useState(false);
  const money = useMemo(() => new Intl.NumberFormat(localeForCurrency(currency), {
    style: "currency", currency, trailingZeroDisplay: "stripIfInteger",
  }), [currency]);
  const [rows, setRows] = useState<string[][] | null>(null);
  const [manual, setManual] = useState<ManualMap>({});
  const [items, setItems] = useState<Item[] | null>(null);
  const [untracked, setUntracked] = useState(0);
  const [receipt, setReceipt] = useState(initialReceipt);
  const compactUpload = !!onSetupChange && !!receipt && !receipt.undoneAt;
  const suggestions = initialReceipt?.batchId === receipt?.batchId && !receipt?.undoneAt
    ? initialReceipt?.suggestions ?? []
    : [];
  const confirmationId = useRef<string | null>(null);
  const [pending, startTransition] = useTransition();

  const fallbackIncome =
    incomeCategories.find((c) => c.name === INCOME_FALLBACK_CATEGORY)?.id ??
    null;

  // The header for manual mapping: the first row with 3+ filled cells.
  const headerRow = useMemo(
    () =>
      rows ? rows.findIndex((r) => r.filter((c) => c.trim()).length >= 3) : -1,
    [rows],
  );

  const preview = (all: string[][], mapping: Mapping) => {
    const { txns, skipped } = toTransactions(all, mapping, currency);
    if (txns.length === 0) {
      toast.error("No transactions found — check the columns.");
      return;
    }
    if (txns.length > MAX_ROWS) {
      toast.error(`That's ${txns.length} rows — import up to ${MAX_ROWS} at a time.`);
      return;
    }
    startTransition(async () => {
      const res = await previewImport(txns).catch(() => null);
      if (!res) {
        toast.error("Couldn’t preview the statement. Please try again.");
        return;
      }
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      setUntracked(res.untracked);
      setItems(
        txns.map((txn, i) => ({
          txn,
          ...res.rows[i]!,
          categoryId: res.rows[i]!.categoryId ??
            (txn.kind === "DEBIT" ? suggestedCategoryId(txn, categories) : null),
          incomeCategoryId: txn.kind === "CREDIT" ? fallbackIncome : null,
        })),
      );
      if (skipped > 0) toast.info(`${skipped} rows without a valid date or ${currency} amount were skipped.`);
    });
  };

  const onFile = (file: File | undefined) => {
    if (!file || pending) return;
    if (!/\.(csv|tsv|xls)$/i.test(file.name) && file.type !== "text/csv") {
      toast.error("Choose a CSV statement. Export PDF or Excel statements as CSV first.");
      return;
    }
    startTransition(async () => {
      // Some banks use .xls for tab-separated text. Reject binary workbooks.
      const text = await file.text().catch(() => null);
      if (!text || text.includes("\0") || text.startsWith("%PDF")) {
        toast.error("Couldn’t read this statement. Export it as CSV and try again.");
        return;
      }
      const parsed = parseCsv(text);
      const mapping = detectColumns(parsed);
      if (!mapping && !parsed.some(row => row.filter(cell => cell.trim()).length >= 4)) {
        toast.error("Choose a CSV with date, description, debit and credit columns.");
        return;
      }
      setManual({});
      setRows(parsed);
      if (mapping) preview(parsed, mapping);
    });
  };

  const applyManual = () => {
    const { date, description, debit, credit } = manual;
    if (!rows || date === undefined || description === undefined || debit === undefined || credit === undefined) {
      toast.error("Pick all four columns.");
      return;
    }
    preview(rows, { headerRow, date, description, debit, credit });
  };

  // A pick applies to every row from the same payee: 12 Swiggy rows, one choice.
  const setCategory = (payee: string, kind: StatementTxn["kind"], id: string | null) =>
    setItems((cur) =>
      cur!.map((it) =>
        it.txn.payee === payee && it.txn.kind === kind
          ? kind === "DEBIT"
            ? { ...it, categoryId: id }
            : { ...it, incomeCategoryId: id }
          : it,
      ),
    );

  const setPayee = (payee: string, kind: StatementTxn["kind"], nextPayee: string) =>
    setItems((cur) =>
      cur!.map((it) =>
        it.txn.payee === payee && it.txn.kind === kind
          ? { ...it, txn: { ...it.txn, payee: nextPayee } }
          : it,
      ),
    );

  const toggle = (i: number, on: boolean) =>
    setItems((cur) => cur!.map((it, j) => (j === i ? { ...it, include: on } : it)));

  const onImport = () => {
    const chosen = items!.filter((it) => it.include);
    if (chosen.length === 0) {
      toast.error("Nothing ticked to import.");
      return;
    }
    if (chosen.some((it) => !it.txn.payee.trim())) {
      toast.error("Add a payee to each selected row.");
      return;
    }
    startTransition(async () => {
      confirmationId.current ??= crypto.randomUUID();
      try {
        const res = await commitImport(
          chosen.map(({ txn, categoryId, incomeCategoryId }) => ({ txn, categoryId, incomeCategoryId })),
          confirmationId.current,
        );
        if (!res.success) {
          toast.error(res.message);
          return;
        }
        setReceipt(res);
        setItems(null);
        setRows(null);
        confirmationId.current = null;
      } catch {
        toast.error("Couldn’t confirm the import. Retry to check the result.");
      }
    });
  };

  const counts = useMemo(() => {
    if (!items) return null;
    const held = (it: Item) =>
      it.txn.kind === "CREDIT" || it.txn.cash || it.txn.cardBill;
    const isNew = (it: Item) => !held(it) && !it.duplicate;
    return {
      fresh: items.filter(isNew).length,
      logged: items.filter((it) => it.duplicate).length,
      unticked: items.filter((it) => !it.duplicate && held(it)).length,
      selected: items.filter((it) => it.include).length,
    };
  }, [items]);

  const header = rows && headerRow >= 0 ? rows[headerRow]! : [];
  const needsMapping = Boolean(rows && !items && !detectColumns(rows));
  const step = items ? "review" : needsMapping ? "mapping" : "upload";
  const stepHeading = useRef<HTMLDivElement>(null);
  const previousStep = useRef(step);

  useEffect(() => {
    onSetupChange?.({ step, pending });
  }, [onSetupChange, step, pending]);

  useEffect(() => {
    if (previousStep.current !== step) {
      previousStep.current = step;
      stepHeading.current?.focus({ preventScroll: true });
      stepHeading.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [step]);

  const startOver = () => {
    setRows(null);
    setItems(null);
    setManual({});
    confirmationId.current = null;
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-6">
      {!onSetupChange && <nav aria-label="Import progress">
        <ol className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {([ ["upload", "Choose file"], ["mapping", "Map columns"], ["review", "Review"] ] as const).map(([key, label], index) => (
            <li key={key} aria-current={step === key ? "step" : undefined} className={step === key ? "font-semibold text-foreground" : "text-muted-foreground"}>
              <span aria-hidden="true">{index + 1}. </span>{label}{key === "mapping" && <span className="text-xs"> (if needed)</span>}
            </li>
          ))}
        </ol>
      </nav>}
      <div key={step} ref={stepHeading} tabIndex={-1} role="region" aria-label={step === "upload" ? "Choose file" : step === "mapping" ? "Map columns" : "Review transactions"} className="scroll-mt-20 space-y-6 outline-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-200">
      {step === "upload" && <Card className={onSetupChange ? "gap-0 border-0 py-0 shadow-none" : undefined}>
        {!onSetupChange && <CardHeader>
          <CardTitle>Import a bank statement</CardTitle>
          <CardDescription>
            Download your statement as CSV from net banking (Excel files: open
            and Save As CSV). It&apos;s read in your browser — only the
            transactions you import are saved.
          </CardDescription>
        </CardHeader>}
        <CardContent className={onSetupChange ? "space-y-3 px-0" : "space-y-4"}>
          <label
            onDragOver={event => {
              event.preventDefault();
              if (!pending) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);
              if (event.dataTransfer.files.length !== 1) {
                toast.error("Drop one statement at a time.");
                return;
              }
              onFile(event.dataTransfer.files[0]);
            }}
            data-dragging={dragging}
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed text-center text-sm hover:bg-muted/50 focus-within:ring-2 focus-within:ring-ring data-[dragging=true]:border-primary data-[dragging=true]:bg-muted [&>*]:pointer-events-none ${compactUpload ? "p-2" : "flex-col p-5"}`}
          >
            <input
              type="file"
              accept=".csv,.tsv,text/csv"
              aria-label="Choose CSV file"
              className="sr-only"
              disabled={pending}
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Upload aria-hidden className="size-5 text-muted-foreground" />
            <span className="font-medium">{compactUpload ? "Import another CSV" : pending ? "Working…" : "Drop or choose a bank statement"}</span>
            {!compactUpload && <span className="text-xs text-muted-foreground">CSV · Up to 1,000 transactions<br />Review before importing</span>}
          </label>
          {!onSetupChange && <div className="space-y-2 text-sm text-muted-foreground">
            <p>Use a Date and Description column, plus separate Debit and Credit columns. Dates can be YYYY-MM-DD or DD/MM/YYYY; amounts must be positive, with the other amount column empty.</p>
            <p>Up to 1,000 transactions per file. You can map other column names after choosing a file.</p>
            <a href="/statement-template.csv" download className="inline-block underline underline-offset-4">Download sample CSV</a>
            <pre className="overflow-x-auto rounded-md border p-3 text-xs" aria-label="CSV format example">{"Date,Description,Debit,Credit\n2026-12-01,Groceries,250,\n2026-12-02,Salary,,30000"}</pre>
          </div>}
          {receipt && (
            <div aria-live="polite" className="space-y-2 rounded-md border p-3">
              <p className="font-medium">{receipt.undoneAt ? "Last import undone" : "Last import completed"}</p>
              <p className="text-sm text-muted-foreground">
                {receipt.expenses} expense {receipt.expenses === 1 ? "entry" : "entries"} · {receipt.income} income {receipt.income === 1 ? "entry" : "entries"}
              </p>
              {!receipt.undoneAt && (
                <div className="flex flex-wrap items-center gap-3">
                  {!onSetupChange && <Link href="/dashboard/transactions" className="text-sm underline">View transactions</Link>}
                  <Button variant="outline" disabled={pending} onClick={() => startTransition(async () => {
                    try {
                      const result = await undoImport(receipt.batchId);
                      if (result.success) setReceipt({ ...receipt, undoneAt: new Date() });
                      else toast.error(result.message);
                    } catch {
                      toast.error("Couldn’t confirm undo. Please try again.");
                    }
                  })}>Undo import</Button>
                </div>
              )}
            </div>
          )}
          {receipt && suggestions.length > 0 && (
            <section aria-label="Suggested monthly bills" className="grid gap-3 rounded-xl border p-3 text-sm">
              <div className="space-y-1">
                <h3 className="font-semibold">Possible monthly bills</h3>
                <p className="text-xs text-muted-foreground">
                  These payments repeated in consecutive months. Add a rule to automatically log future expenses when Telegram is connected. Undoing an import keeps any rules you add.
                </p>
              </div>
              <div className="grid max-h-64 gap-3 overflow-y-auto">
                {suggestions.map(bill => (
                  <SuggestedBill
                    key={bill.id}
                    bill={bill}
                    amount={money.format(bill.amount)}
                    categoryName={categories.find(c => c.id === bill.categoryId)?.name}
                    pending={pending}
                    onAdd={(bucket) => startTransition(async () => {
                      try {
                        const result = await confirmMonthlyBill(receipt.batchId, bill.id, bucket);
                        if (result.success) toast.success(`${bill.note} added to Recurring`);
                        else toast.error(result.message);
                      } catch {
                        toast.error("Couldn’t confirm the rule. Check Recurring before retrying.");
                      }
                    })}
                  />
                ))}
              </div>
            </section>
          )}
        </CardContent>
      </Card>}

      {needsMapping && (
        <Card>
          <CardHeader>
            <CardTitle>Which columns are which?</CardTitle>
            <CardDescription>
              We couldn&apos;t recognise this bank&apos;s layout. Pick the
              columns once.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["date", "Date"],
                ["description", "Description"],
                ["debit", "Withdrawal / debit"],
                ["credit", "Deposit / credit"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1.5">
                <Label>{label}</Label>
                <Select
                  value={manual[key]?.toString()}
                  onValueChange={(v) => setManual((m) => ({ ...m, [key]: Number(v) }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a column" />
                  </SelectTrigger>
                  <SelectContent>
                    {header.map((h, i) => (
                      <SelectItem key={i} value={String(i)}>
                        {h.trim() || `Column ${i + 1}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button onClick={applyManual} disabled={pending}>{pending ? "Reading…" : "Read statement"}</Button>
              <Button variant="outline" onClick={startOver} disabled={pending}>Choose another file</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {items && counts && (
        <Card>
          <CardHeader className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <CardTitle>Review</CardTitle>
              <CardDescription>
                {counts.fresh} new · {counts.logged} already logged ·{" "}
                {counts.unticked} left unchecked (credits, cash or card bills)
              </CardDescription>
              {untracked > 0 && (
                <p className="text-sm text-amber-600">
                  You logged {money.format(untracked)} as Untracked in this
                  period. If these rows are what it was, delete that entry
                  after importing so it isn&apos;t counted twice.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={pending} onClick={() => {
                if (rows && !detectColumns(rows)) setItems(null);
                else startOver();
              }}>{rows && !detectColumns(rows) ? "Back to columns" : onSetupChange ? "Cancel" : "Choose another file"}</Button>
              <Button onClick={onImport} disabled={pending || counts.selected === 0}>
                {pending ? "Importing…" : `Import ${counts.selected}`}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="min-w-0 max-sm:px-3">
            <Table className="max-md:block">
              <TableHeader className="max-md:sr-only">
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>Date</TableHead>
                  <TableHead>Payee</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody className="max-md:block">
                {items.map((it, i) => (
                  <TableRow key={i} data-include={it.include} className="data-[include=false]:opacity-60 max-md:grid max-md:grid-cols-[auto_1fr_auto] max-md:items-center max-md:py-2 max-md:[&>td]:p-1">
                    <TableCell>
                      <Checkbox
                        checked={it.include}
                        onCheckedChange={(v) => toggle(i, v === true)}
                        aria-label={`Import ${it.txn.payee}`}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{it.txn.date}</TableCell>
                    <TableCell className="max-md:col-span-3 max-md:row-start-2 md:min-w-44">
                      <Input
                        aria-label={`Payee ${i + 1}`}
                        className="h-9"
                        maxLength={100}
                        value={it.txn.payee}
                        onChange={(event) => setPayee(it.txn.payee, it.txn.kind, event.target.value)}
                        title={it.txn.narration}
                      />
                    </TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${it.txn.kind === "CREDIT" ? "text-emerald-600" : ""}`}
                    >
                      {it.txn.kind === "CREDIT" ? "+" : ""}
                      {money.format(it.txn.amount)}
                    </TableCell>
                    <TableCell className="max-md:col-span-3 md:min-w-48">
                      {it.txn.kind === "DEBIT" ? (
                        <CategoryCombobox
                          categories={categories}
                          value={it.categoryId ?? undefined}
                          onChange={(id) => setCategory(it.txn.payee, "DEBIT", id ?? null)}
                          placeholder="Uncategorised"
                        />
                      ) : (
                        <Select
                          value={it.incomeCategoryId ?? undefined}
                          onValueChange={(v) => setCategory(it.txn.payee, "CREDIT", v)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder={INCOME_FALLBACK_CATEGORY} />
                          </SelectTrigger>
                          <SelectContent>
                            {incomeCategories.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </TableCell>
                    <TableCell className="max-md:col-span-3 max-md:empty:hidden">
                      {it.duplicate ? (
                        <Badge variant="secondary">Already logged?</Badge>
                      ) : it.txn.cash ? (
                        <Badge variant="outline">Cash withdrawal</Badge>
                      ) : it.txn.cardBill ? (
                        <Badge variant="outline">Card bill</Badge>
                      ) : it.txn.kind === "CREDIT" ? (
                        <Badge variant="outline">Credit</Badge>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      </div>
    </div>
  );
}

function SuggestedBill({
  bill,
  amount,
  categoryName,
  pending,
  onAdd,
}: {
  bill: MonthlyBill;
  amount: string;
  categoryName?: string;
  pending: boolean;
  onAdd: (bucket: MonthlyBill["bucket"]) => void;
}) {
  const [bucket, setBucket] = useState(bill.bucket);
  return (
    <div className="grid min-w-0 gap-2 border-t pt-3">
      <div className="flex items-baseline justify-between gap-2 font-medium">
        <span className="break-all">{bill.note}</span>
        <span data-money>{amount}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {bill.isMonthEnd ? "Last day" : `Day ${bill.dayOfMonth}`} of each month
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {bill.categoryId ? (
          <span className="text-xs">
            {BUCKET_META[bucket].label} · {categoryName}
          </span>
        ) : (
          <Select
            disabled={pending}
            value={bucket}
            onValueChange={(value) => setBucket(value as typeof bucket)}
          >
            <SelectTrigger aria-label={`Bucket for ${bill.note}`} size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BUCKETS.map((b) => (
                <SelectItem value={b} key={b}>
                  {BUCKET_META[b].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          size="sm"
          disabled={pending}
          aria-label={`Add monthly rule for ${bill.note}`}
          onClick={() => onAdd(bucket)}
        >
          Add rule
        </Button>
      </div>
    </div>
  );
}
