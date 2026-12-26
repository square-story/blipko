"use client";

import { useEffect, useState, useTransition } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { DatePicker } from "@/components/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { exportTransactions, previewTransactionExport, type ExportScope } from "@/lib/actions/transaction-export";
import { toast } from "@/lib/toast";

export function TransactionExport({ timezone, revision }: { timezone: string; revision: string }) {
  const [scope, setScope] = useState<ExportScope>({ type: "all", from: "", to: "" });
  const [preview, setPreview] = useState<{key:string; message:string; total:number} | null>(null);
  const [pending, startDownload] = useTransition();
  const invalid = Boolean(scope.from && scope.to && scope.from > scope.to);
  const key = JSON.stringify([scope, revision]);
  useEffect(() => {
    if (invalid) return;
    let active = true;
    previewTransactionExport(scope).then(({ total, expenses, income }) => {
      if (active) setPreview({ key, total, message: `${total} transaction${total === 1 ? "" : "s"} · ${income} income · ${expenses} expense${expenses === 1 ? "" : "s"}` });
    }).catch(() => {
      if (active) setPreview({ key, total: 0, message: "Could not preview this export. Refresh to try again." });
    });
    return () => { active = false; };
  }, [scope, key, invalid]);

  const download = () => startDownload(async () => {
    try {
      const { csv, filename } = await exportTransactions(scope);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error("Could not download the CSV. Please try again.");
    }
  });

  return (
    <Card id="export" tabIndex={-1} className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Export transactions (CSV)</CardTitle>
        <CardDescription>Leave dates empty to include all dates. Statement dates use {timezone}.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-2 text-sm">Transaction type
            <Select value={scope.type} onValueChange={type => setScope(current => ({ ...current, type: type as ExportScope["type"] }))}>
              <SelectTrigger aria-label="Transaction type" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All transactions</SelectItem>
                <SelectItem value="expense">Expenses</SelectItem>
                <SelectItem value="income">Income</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="grid gap-2 text-sm">From date
            <DatePicker label="From date" value={scope.from} max={scope.to || undefined} onChange={from => setScope(current => ({ ...current, from }))} />
          </label>
          <label className="grid gap-2 text-sm">To date
            <DatePicker label="To date" value={scope.to} min={scope.from || undefined} onChange={to => setScope(current => ({ ...current, to }))} />
          </label>
        </div>
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {invalid ? "Choose an end date on or after the start date." : preview?.key === key ? preview.message : "Counting transactions…"}
        </p>
        <Button onClick={download} disabled={invalid || pending || preview?.key !== key || !preview.total}>
          <Download aria-hidden="true" />{pending ? "Preparing CSV…" : "Download transactions CSV"}
        </Button>
      </CardContent>
    </Card>
  );
}
