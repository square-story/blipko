// Kept in the web workspace because production builds may run with `web/` as
// the build context and cannot resolve the backend workspace's source tree.
export interface RecurringSchedule {
  dayOfMonth: number;
  frequency?: string;
  dayOfWeek?: number | null;
  monthOfYear?: number | null;
  isMonthEnd?: boolean;
}

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// Key of the occurrence due in this scheduling period, or null before it is due.
// Weekly keys use the most recent selected weekday, allowing missed-day catch-up.
export function recurringOccurrenceKey(
  rule: RecurringSchedule,
  date: CalendarDate,
): string | null {
  const { year, month, day } = date;
  if (rule.frequency === "WEEKLY") {
    if (rule.dayOfWeek == null) return null;
    const today = new Date(Date.UTC(year, month - 1, day));
    today.setUTCDate(day - ((today.getUTCDay() - rule.dayOfWeek + 7) % 7));
    return `W:${ymd(today)}`;
  }
  const dueMonth = rule.frequency === "YEARLY" ? rule.monthOfYear : month;
  if (dueMonth == null) return null;
  const lastDay = new Date(Date.UTC(year, dueMonth, 0)).getUTCDate();
  const dueDay = rule.isMonthEnd ? lastDay : Math.min(rule.dayOfMonth, lastDay);
  if (month < dueMonth || (month === dueMonth && day < dueDay)) return null;
  return rule.frequency === "YEARLY" ? `Y:${year}` : `${year}-${pad(month)}`;
}
export function recurringOnDate(
  rule: RecurringSchedule,
  date: CalendarDate,
): boolean {
  const { year, month, day } = date;
  if (rule.frequency === "WEEKLY") {
    return (
      new Date(Date.UTC(year, month - 1, day)).getUTCDay() === rule.dayOfWeek
    );
  }
  if (rule.frequency === "YEARLY" && month !== rule.monthOfYear) return false;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return (
    day === (rule.isMonthEnd ? lastDay : Math.min(rule.dayOfMonth, lastDay))
  );
}

export function recurringScheduleLabel(rule: RecurringSchedule): string {
  if (rule.frequency === "WEEKLY") {
    return `Every ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][rule.dayOfWeek ?? 0]}`;
  }
  const day = rule.isMonthEnd ? "last day" : `day ${rule.dayOfMonth}`;
  if (rule.frequency === "YEARLY") {
    const month = new Intl.DateTimeFormat("en", {
      month: "long",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(2000, (rule.monthOfYear ?? 1) - 1, 1)));
    return `Every year · ${month} · ${day}`;
  }
  return rule.isMonthEnd
    ? "Last day of each month"
    : `Day ${rule.dayOfMonth} of each month`;
}
