# Dashboard workflow verification

Branch: `fix/dashboard-workflow-gaps`

## Changes

- Single active sidebar entry, including Income under Transactions.
- Manual expense/income creation, authenticated ownership validation, and atomic linked-box diversion.
- Dashboard empty-state expense entry and Telegram actions; homepage Telegram bot action.
- Command palette searches the signed-in user's transaction notes/raw text and income sources.
- Empty tables display Page 1 of 1.
- Category analytics selects historical budget cycles, retaining URL state and matching drilldowns.
- Savings-rate wording omits a current-cycle percentage when no earnings were logged.
- Recurring monthly days 1–31, month-end, weekly, and yearly schedules, including short-month/leap-year handling, scheduler occurrence keys, reminders, list labels, and commitment analytics.
- CSV example/template and format guidance.
- Accessible names on sidebar and marketing theme controls.

## Automated end-to-end test

Run `pnpm test:e2e:web`. Configuration: `playwright.web.config.ts`.

Requires the local database to be migrated and the web environment configured. The runner loads `web/.env.local`, `web/.env`, then root `.env`, without overriding existing environment values. It reuses localhost:3000 or starts Next; `WEB_TEST_PORT` changes the port. Restart an existing Next dev server after regenerating Prisma clients.

The suite creates a disposable user and real database session. It exercises UI/server actions, checks persisted rows, reloads pages, and deletes the user and cascading test data afterward. No application authentication bypass is added.

Coverage:

1. Active navigation, empty pagination, accessible collapse control, dashboard entry action.
2. Expense and income creation, reload persistence, command-palette search and result navigation.
3. Historical category-cycle selection and URL persistence, CSV template download, homepage Telegram action and theme labels.
4. Weekly, yearly, and month-end recurring schedules persisted through the UI and verified after reload.

Result: **4 passed**.

## Other checks

- Backend Vitest: **594 passed**.
- Web Vitest: **158 passed**.
- Backend TypeScript build, web TypeScript check, and web production build passed.
- ESLint on changed TypeScript files: no errors; existing recurring-form React Hook Form and unused-variable warnings remain.
- `git diff --check` passed.

## Yab verification

Used `/yab-browser` against localhost:3000 after restarting the dev server:

- Add Expense dialog opens, and zero amount displays “Must be positive.”
- Recurring form exposes Monthly/Weekly/Yearly; selecting Weekly shows Weekday.
- Historical category selector lists available budget cycles.
- Import page exposes the CSV format/example/template.

No financial records were saved through the user's Yab session. Automated writes were scoped to the disposable test user. Telegram message delivery and OAuth provider login were not exercised.

The earlier report of blank analytics tabs was a browser-snapshot limitation; the charts render and were not replaced.
