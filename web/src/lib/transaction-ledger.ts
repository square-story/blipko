import "server-only";
import { Prisma, type Bucket } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { zonedStartOfDayUtc } from "@/lib/time";

export type LedgerFilters = {
  type?: "expense" | "income" | "all";
  search?: string;
  categoryId?: string;
  bucket?: string;
  from?: Date;
  to?: Date;
  toExclusive?: Date;
  sort?: string;
};

type BaseRow = {
  id: string;
  date: Date;
  amount: number;
  note: string | null;
  rawText: string;
  categoryId: string | null;
  categoryName: string | null;
};

export type LedgerRow = BaseRow &
  (
    | { type: "expense"; bucket: Bucket; source: string }
    | { type: "income"; bucket: null; source: string | null }
  );

// Calendar inputs use the account timezone. Existing chart links encode a day
// as an epoch instant, with the "to" day inclusive.
export function ledgerDateBound(
  value: string | undefined,
  timezone: string,
  endOfDay = false,
): Date | undefined {
  if (!value) return undefined;
  if (/^-?\d{1,14}$/.test(value)) {
    return new Date(Number(value) + (endOfDay ? 86_399_999 : 0));
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  )
    return undefined;
  if (!endOfDay) return zonedStartOfDayUtc(y, m, d, timezone);
  return new Date(zonedStartOfDayUtc(y, m, d + 1, timezone).getTime() - 1);
}

// The exclusive boundary after a calendar day avoids timestamp precision
// assumptions when comparing records stored with database microseconds.
export function ledgerDateAfterDay(
  value: string | undefined,
  timezone: string,
): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  )
    return undefined;
  return zonedStartOfDayUtc(y, m, d + 1, timezone);
}

function matchingRows(userId: string, f: LedgerFilters) {
  const q = Prisma.sql;
  const wallTime = (value: Date) =>
    value.toISOString().replace("T", " ").replace("Z", "");
  const sources = [];
  if (f.type !== "income") {
    sources.push(q`SELECT 'expense'::text AS type, e.id, e.date, e.amount, e."categoryId", c.name AS "categoryName",
      e.note, e."rawText", e.source::text AS source, e.bucket::text AS bucket
      FROM "Expense" e LEFT JOIN "Category" c ON c.id = e."categoryId"
      WHERE e."userId" = ${userId} AND NOT e."isDeleted"`);
  }
  if (f.type !== "expense") {
    sources.push(q`SELECT 'income'::text AS type, i.id, i.date, i.amount, i."categoryId", c.name AS "categoryName",
      i.note, i."rawText", i.source, NULL::text AS bucket
      FROM "Income" i LEFT JOIN "IncomeCategory" c ON c.id = i."categoryId"
      WHERE i."userId" = ${userId} AND NOT i."isDeleted"`);
  }
  const conditions = [];
  // Expense and Income timestamps are stored without a time zone. Cast the
  // parameters to the same type so PostgreSQL doesn't apply its session zone
  // when comparing a timestamptz bind value to the local wall-clock column.
  if (f.from) conditions.push(q`date >= ${wallTime(f.from)}::timestamp`);
  if (f.toExclusive)
    conditions.push(q`date < ${wallTime(f.toExclusive)}::timestamp`);
  else if (f.to) conditions.push(q`date <= ${wallTime(f.to)}::timestamp`);
  if (f.categoryId)
    conditions.push(
      q`"categoryId" IN (${Prisma.join(f.categoryId.split("."))})`,
    );
  if (f.bucket)
    conditions.push(q`bucket IN (${Prisma.join(f.bucket.split("."))})`);
  if (f.search?.trim()) {
    const pattern = "%" + f.search.trim().replace(/[\\_%]/g, "\\$&") + "%";
    conditions.push(
      q`(note ILIKE ${pattern} OR "rawText" ILIKE ${pattern} OR source ILIKE ${pattern})`,
    );
  }
  return q`FROM (${Prisma.join(sources, " UNION ALL ")}) ledger
    ${conditions.length ? q`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty}`;
}

export async function getLedgerRows(
  userId: string,
  filters: LedgerFilters,
  pagination?: { offset: number; limit: number },
): Promise<LedgerRow[]> {
  const [field, direction] = (filters.sort || "date.desc").split(".");
  const sortColumns: Record<string, Prisma.Sql> = {
    date: Prisma.sql`date`,
    amount: Prisma.sql`amount`,
    note: Prisma.sql`note`,
    categoryName: Prisma.sql`"categoryName"`,
    bucket: Prisma.sql`bucket`,
  };
  const order = Object.hasOwn(sortColumns, field)
    ? sortColumns[field]
    : sortColumns.date;
  return prisma.$queryRaw<
    LedgerRow[]
  >`SELECT id, type, date, amount::double precision AS amount, "categoryId", "categoryName", note, "rawText", source, bucket
    ${matchingRows(userId, filters)} ORDER BY ${order} ${direction === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`}, type, id
    ${pagination ? Prisma.sql`LIMIT ${pagination.limit} OFFSET ${pagination.offset}` : Prisma.empty}`;
}

export async function getLedgerCounts(userId: string, filters: LedgerFilters) {
  const [counts] = await prisma.$queryRaw<
    {
      expenses: number;
      income: number;
      total: number;
      moneyIn: number;
      moneyOut: number;
    }[]
  >`SELECT
    COUNT(*) FILTER (WHERE type = 'expense')::int AS expenses,
    COUNT(*) FILTER (WHERE type = 'income')::int AS income,
    COUNT(*)::int AS total,
    COALESCE(SUM(amount) FILTER (WHERE type = 'income'),0)::double precision AS "moneyIn",
    COALESCE(SUM(amount) FILTER (WHERE type = 'expense'),0)::double precision AS "moneyOut"
    ${matchingRows(userId, filters)}`;
  return counts;
}
