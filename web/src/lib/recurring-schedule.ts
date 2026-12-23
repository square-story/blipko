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
