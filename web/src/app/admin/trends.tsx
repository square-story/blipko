import { Panel, usd } from "./shared";

export type Point = {
  day: Date;
  accounts: number;
  active: number;
  credits: number;
  cost: number | null;
  calls: number;
  unpriced: number;
  telegram: number;
  blocked: number;
};
export function Trend({
  rows,
  metric,
  title,
}: {
  rows: Point[];
  metric: "accounts" | "active" | "credits" | "cost";
  title: string;
}) {
  const max = Math.max(...rows.map((row) => row[metric] ?? 0), 0);
  const label = (day: Date) =>
    day.toLocaleDateString("en-GB", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  const format = (value: number | null) =>
    metric === "cost" ? usd(value) : (value ?? 0).toLocaleString();
  return (
    <Panel
      title={title}
      description={
        max
          ? "Daily peak · " + format(max)
          : "No positive values in this period"
      }
    >
      <div className="flex h-32 items-end justify-around gap-px border-b bg-linear-to-t from-muted/40 to-transparent">
        {rows.map((row) => {
          const value = row[metric];
          const text = label(row.day) + " · " + format(value);
          return (
            <div
              key={row.day.toISOString()}
              className="group relative flex h-full min-w-0 flex-1 items-end justify-center"
              tabIndex={0}
              aria-label={text}
            >
              <div
                className="w-full max-w-10 rounded-t-sm bg-primary/80 group-hover:bg-primary"
                style={{ height: max ? ((value ?? 0) / max) * 100 + "%" : 0 }}
              />
              <span className="pointer-events-none absolute -top-5 hidden whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs text-background group-hover:block group-focus:block">
                {text}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>{label(rows[0].day)}</span>
        {rows.length > 1 && <span>{label(rows[rows.length - 1].day)}</span>}
      </div>
    </Panel>
  );
}
