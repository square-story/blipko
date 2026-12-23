import type { LedgerRow } from "@/lib/transaction-ledger";
import { zonedYmd } from "@/lib/time";

function csvCell(value: string) {
  // Spreadsheet programs evaluate formulas even inside quoted CSV fields.
  const text = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

export function transactionCsv(rows: LedgerRow[], timezone: string) {
  const lines = ["Date,Description,Debit,Credit,Category,Bucket,Source"];
  for (const row of rows) {
    const amount = row.amount.toFixed(2);
    lines.push(
      [
        zonedYmd(row.date, timezone),
        row.note || row.rawText || row.categoryName || row.type,
        row.type === "expense" ? amount : "",
        row.type === "income" ? amount : "",
        row.categoryName ?? "",
        row.bucket ?? "",
        row.source ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\r\n");
}
