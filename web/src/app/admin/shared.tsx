import Link from "next/link";
import type { ReactNode } from "react";
import type { AdminAudit } from "@prisma/client";
import {
  Card,
  CardTitle,
  CardHeader,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";

export type Query = Promise<Record<string, string | string[] | undefined>>;
export const today = () => new Date(new Date().toISOString().slice(0, 10));
export const dateTime = (date?: Date | null) =>
  date
    ? date.toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      })
    : "—";
export function usd(cost: number | null | undefined) {
  if (cost == null) return "—";
  if (cost > 0 && cost < 0.0001) return "<$0.0001";
  return cost.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: cost < 1 ? 4 : 2,
  });
}
export function period(value: unknown) {
  const days = [1, 7, 30, 90].includes(Number(value)) ? Number(value) : 7;
  return { days, start: new Date(+today() - (days - 1) * 86400000) };
}
export function Heading({
  title,
  description,
  days,
  children,
}: {
  title: string;
  description: string;
  days?: number;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {days && (
        <nav
          aria-label="Time range"
          className="flex rounded-lg border bg-background p-1"
        >
          {[1, 7, 30, 90].map((n) => (
            <Button
              asChild
              key={n}
              size="sm"
              variant={days === n ? "secondary" : "ghost"}
            >
              <Link
                prefetch={false}
                aria-current={n === days ? "page" : undefined}
                href={`?days=${n}`}
              >
                {n === 1 ? "Today" : n + "d"}
              </Link>
            </Button>
          ))}
        </nav>
      )}
      {children}
    </div>
  );
}
export function Stats({ items }: { items: [string, ReactNode, ReactNode][] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(([label, value, detail]) => (
        <Card key={label} className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardDescription>{label}</CardDescription>
            <CardTitle className="break-words text-2xl tracking-tight">
              {value}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-xs text-muted-foreground">
            {detail}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
export function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="min-w-0 gap-4">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
export function GridTable({
  headers,
  rows,
  empty = "No records yet",
}: {
  headers: string[];
  rows: ReactNode[][];
  empty?: string;
}) {
  if (!rows.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{empty}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {headers.map((label) => (
            <TableHead key={label}>{label}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((cells, i) => (
          <TableRow key={i}>
            {cells.map((cell, j) => (
              <TableCell key={j}>{cell}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function Audit({ rows }: { rows: AdminAudit[] }) {
  return (
    <Panel title="Admin activity" description="Recent changes · UTC">
      <GridTable
        headers={["When", "Action", "Scope", "Reason", "Values"]}
        rows={rows.map((row) => [
          dateTime(row.createdAt),
          row.action,
          row.targetId ? (
            <Link
              key={row.id}
              href={`/admin/users/${row.targetId}`}
              className="underline"
            >
              Account
            </Link>
          ) : (
            "Global"
          ),
          <span
            key={row.id}
            className="block max-w-64 whitespace-normal break-words"
          >
            {row.reason}
          </span>,
          Object.entries(row.details ?? {})
            .map(([k, v]) => k + " " + (v ?? "default"))
            .join(" · ") || "—",
        ])}
      />
    </Panel>
  );
}
