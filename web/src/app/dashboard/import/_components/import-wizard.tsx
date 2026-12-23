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
  previewImport,
  undoImport,
} from "@/lib/actions/import";
import { parseCsv } from "@/lib/import/csv";
import {
  type Mapping,
  type StatementTxn,
  detectColumns,
  suggestedCategoryId,
  toTransactions,
} from "@/lib/import/statement";
import { INCOME_FALLBACK_CATEGORY, formatMoney } from "@/lib/budget";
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

export function ImportWizard({
  categories,
  incomeCategories,
  initialReceipt = null,
}: {
  initialReceipt?: ImportReceiptView | null;
  categories: CategoryStat[];
  incomeCategories: IncomeCategoryOption[];
}) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [manual, setManual] = useState<ManualMap>({});
  const [items, setItems] = useState<Item[] | null>(null);
  const [untracked, setUntracked] = useState(0);
  const [receipt, setReceipt] = useState(initialReceipt);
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
    const { txns, skipped } = toTransactions(all, mapping);
    if (txns.length === 0) {
      toast.error("No transactions found — check the columns.");
      return;
    }
    if (txns.length > MAX_ROWS) {
      toast.error(`That's ${txns.length} rows — import up to ${MAX_ROWS} at a time.`);
      return;
    }
    startTransition(async () => {
      const res = await previewImport(txns);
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
      if (skipped > 0) toast.info(`${skipped} rows without a date or amount were skipped.`);
    });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    // Parsed here, in the browser: the statement itself never leaves the device.
    const parsed = parseCsv(await file.text());
    setItems(null);
    confirmationId.current = null;
    setManual({});
    setRows(parsed);
    const mapping = detectColumns(parsed);
    if (mapping) preview(parsed, mapping);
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
    if (previousStep.current !== step) {
      previousStep.current = step;
      stepHeading.current?.focus();
    }
  }, [step]);

  const startOver = () => {
    setRows(null);
    setItems(null);
    setManual({});
    confirmationId.current = null;
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <nav aria-label="Import progress">
        <ol className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {([ ["upload", "Choose file"], ["mapping", "Map columns"], ["review", "Review"] ] as const).map(([key, label], index) => (
            <li key={key} aria-current={step === key ? "step" : undefined} className={step === key ? "font-semibold text-foreground" : "text-muted-foreground"}>
              <span aria-hidden="true">{index + 1}. </span>{label}{key === "mapping" && <span className="text-xs"> (if needed)</span>}
            </li>
          ))}
        </ol>
      </nav>
      <div key={step} ref={stepHeading} tabIndex={-1} role="region" aria-label={step === "upload" ? "Choose file" : step === "mapping" ? "Map columns" : "Review transactions"} className="space-y-6 outline-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-200">
      {step === "upload" && <Card>
        <CardHeader>
          <CardTitle>Import a bank statement</CardTitle>
          <CardDescription>
            Download your statement as CSV from net banking (Excel files: open
            and Save As CSV). It&apos;s read in your browser — only the
            transactions you import are saved.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Label
            htmlFor="statement"
            className="flex w-fit cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
          >
            <Upload className="size-4" />
            {pending ? "Reading…" : "Choose CSV file"}
          </Label>
          <input
            id="statement"
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={pending}
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>Use a Date and Description column, plus separate Debit and Credit columns. Dates can be YYYY-MM-DD or DD/MM/YYYY; amounts must be positive, with the other amount column empty.</p>
            <p>Up to 1,000 transactions per file. You can map other column names after choosing a file.</p>
            <a href="/statement-template.csv" download className="inline-block underline underline-offset-4">Download sample CSV</a>
            <pre className="overflow-x-auto rounded-md border p-3 text-xs" aria-label="CSV format example">{"Date,Description,Debit,Credit\n2026-12-01,Groceries,250,\n2026-12-02,Salary,,30000"}</pre>
          </div>
          {receipt && (
            <div aria-live="polite" className="space-y-2 rounded-md border p-3">
              <p className="font-medium">{receipt.undoneAt ? "Last import undone" : "Last import completed"}</p>
              <p className="text-sm text-muted-foreground">
                {receipt.expenses} expense {receipt.expenses === 1 ? "entry" : "entries"} · {receipt.income} income {receipt.income === 1 ? "entry" : "entries"}
              </p>
              {!receipt.undoneAt && (
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/dashboard/transactions" className="text-sm underline">View transactions</Link>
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
          <CardHeader className="flex-col items-start justify-between gap-4 space-y-0 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <CardTitle>Review</CardTitle>
              <CardDescription>
                {counts.fresh} new · {counts.logged} already logged ·{" "}
                {counts.unticked} credits, cash &amp; card bills (unticked)
              </CardDescription>
              {untracked > 0 && (
                <p className="text-sm text-amber-600">
                  You logged {formatMoney(untracked)} as Untracked in this
                  period. If these rows are what it was, delete that entry
                  after importing so it isn&apos;t counted twice.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={pending} onClick={() => {
                if (rows && !detectColumns(rows)) setItems(null);
                else startOver();
              }}>{rows && !detectColumns(rows) ? "Back to columns" : "Choose another file"}</Button>
              <Button onClick={onImport} disabled={pending || counts.selected === 0}>
                {pending ? "Importing…" : `Import ${counts.selected}`}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>Date</TableHead>
                  <TableHead>Payee</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((it, i) => (
                  <TableRow key={i} className={it.include ? "" : "opacity-60"}>
                    <TableCell>
                      <Checkbox
                        checked={it.include}
                        onCheckedChange={(v) => toggle(i, v === true)}
                        aria-label={`Import ${it.txn.payee}`}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{it.txn.date}</TableCell>
                    <TableCell className="min-w-44">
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
                      {formatMoney(it.txn.amount)}
                    </TableCell>
                    <TableCell className="min-w-48">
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
                    <TableCell>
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
