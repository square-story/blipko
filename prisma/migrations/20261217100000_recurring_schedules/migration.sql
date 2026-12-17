ALTER TABLE "RecurringRule"
  ADD COLUMN "frequency" TEXT NOT NULL DEFAULT 'MONTHLY',
  ADD COLUMN "dayOfWeek" INTEGER,
  ADD COLUMN "monthOfYear" INTEGER,
  ADD COLUMN "isMonthEnd" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RecurringRule" ADD CONSTRAINT "RecurringRule_schedule_check" CHECK (
  "frequency" IN ('MONTHLY', 'WEEKLY', 'YEARLY') AND
  "dayOfMonth" BETWEEN 1 AND 31 AND
  ("frequency" <> 'WEEKLY' OR ("dayOfWeek" IS NOT NULL AND "dayOfWeek" BETWEEN 0 AND 6)) AND
  ("frequency" <> 'YEARLY' OR ("monthOfYear" IS NOT NULL AND "monthOfYear" BETWEEN 1 AND 12))
);
