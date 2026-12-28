<div align="center">

![Blipko Banner](public/Banner.png)


### Know where your salary goes. Just chat.

**Blipko is a conversational personal-budget tracker on Telegram.** Log what you spend in plain language —
by text or voice, in English, Hindi, Hinglish, Malayalam, or Manglish — and Blipko sorts it into a 50/30/20
budget, tells you what's left, and answers questions about your money. No app to install. No forms. Just a chat.


in telegram now: [![Telegram](https://img.shields.io/badge/Telegram-Bot-229ED9?style=flat-square&logo=telegram&logoColor=white)](https://t.me/Blipko_bot)

![Telegram Profile](web/public/blipko.telegram.profile.png)

[![Live](https://img.shields.io/badge/live-blipko.lol-a3b18a?style=flat-square)](https://blipko.lol)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16-000?style=flat-square&logo=nextdotjs)](https://nextjs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma-4169e1?style=flat-square&logo=postgresql&logoColor=white)](https://www.prisma.io/)
[![Telegram](https://img.shields.io/badge/Telegram-Bot-229ED9?style=flat-square&logo=telegram&logoColor=white)](https://core.telegram.org/bots)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)

</div>

---

## Why Blipko

Most months, the salary just… disappears. Traditional budgeting apps ask you to install something, open it,
tap through forms, and pick categories — so most people quit by week two.

Blipko removes every bit of that friction. You already have Telegram open. Type `chai 30` and it's logged,
categorized, and counted against your budget in under a second. The discipline of budgeting, with the effort
of texting a friend.

---

## How it works

```
You:   chai 30
Blipko: ✅ ₹30 → Wants · Food
        Wants left this cycle: ₹14,770 / ₹15,000

You:   🎤 (voice note) "auto eighty to office"
Blipko: ✅ ₹80 → Needs · Transport

You:   /status
Blipko: 📊 This cycle — Day 15 of 30
        🏠 Needs   ▓▓▓░░░░░░░  ₹12,500 / ₹25,000  (50%)
        🎯 Wants   ▓▓▓▓░░░░░░  ₹9,200 / ₹15,000   (61%)
        💰 Savings ▓░░░░░░░░░  ₹2,000 / ₹10,000   (20%)
        Safe daily spend left:  Needs ₹833/day · Wants ₹420/day

You:   can I afford a 4000 pair of shoes?
Blipko: You've got ₹5,800 left in Wants with 15 days to go, so ₹4,000 fits —
        but it leaves you ~₹120/day. Doable if you go easy on eating out.

You:   set aside 2000 for the Goa trip
Blipko: Ready to move ₹2,000 into your Goa trip box.

        ➡️ Add ₹2,000 to Goa trip
        [ ✅ Confirm ]  [ ✖️ Cancel ]
```

---

## Features

### 💬 Conversational capture
Log a spend the way you'd say it — `chai 30`, `auto 80 office`, `petrol 500 koduthu`, `netflix 199`. The AI
reads informal, code-mixed Indian languages (English / Hindi / Hinglish / Malayalam / Manglish), extracts the
amount, picks the category, and assigns a bucket. Send a **voice note** and it's transcribed and logged too.

### 🪣 Automatic 50/30/20 budgeting
Every spend lands in **Needs (50%)**, **Wants (30%)**, or **Savings (20%)** — the proven rule, fully
adjustable. Budgets run on a **payday-aware cycle** (set your payday; day 1 = calendar month), and your
effective income is `max(expected salary, income logged this cycle)` so salaried and variable-income users
both work.

### 🧭 Guided onboarding
A short wizard on the dashboard, not a form: enter your take-home income → tap the spending groups you
actually have (common ones pre-ticked) → Blipko auto-creates their subcategories with **income-based budget
suggestions** → choose how hard it should nudge you. Then tap **Connect Telegram** to link your chat, and
you're tracking.

### 🗂️ Category taxonomy with per-category limits
Seven parent groups (Essentials, Food & Drinks, Transportation, Entertainment & Leisure, Health & Wellness,
Miscellaneous, Savings) break down into leaf categories (Rent, Groceries, Eating Out, Fuel…). Each leaf can
carry a **monthly limit**, editable on the web or via chat.

### 🏦 Boxes — named savings goals
Set money aside in named funds — a trip, an emergency fund — and track progress toward a target. `add 5000 to
Goa trip`, or manage them on the dashboard. Savings stop being whatever's left over and become a thing with a
name and a finish line.

### 🤖 Ask anything
Beyond logging, Blipko answers free-form questions grounded in *your* real data via a tool-calling agent:

> "how much did I spend on food this month?" · "what's my biggest expense?" · "am I spending more than last month?"
> · "can I afford a 5000 phone?" · "what can you do?"

**The numbers aren't the model's.** Every amount is formatted and every comparison decided in code before the
AI ever sees it — affordability returns a yes/tight/no verdict, cycle comparisons return the delta and
direction, budget health returns a status. The AI picks which figures to look up; it doesn't do the arithmetic.
Empty results say *nothing was logged*, never "you spent ₹0", and anything the assistant states that didn't
come from a lookup is flagged in the logs.

It can also make changes — edit or delete a spend, set up a recurring rule, move money into a box — but it
only ever *proposes*. You get a one-line summary built from the actual rows it would touch, plus Confirm and
Cancel buttons. Nothing is written until you tap.

### 🔔 Reminders you control
Proactive nudges before you blow a bucket — but **opt-in by intensity**, default off:

| Dosage | What you get |
|---|---|
| **Off** | Nothing (default) |
| **Gentle** | 80% and over-budget warnings, once per cycle |
| **Aggressive** | + a 50% heads-up and a daily check-in |
| **Relentless** | Daily check-in and repeated over-budget alerts |

### 🔁 Recurring income & expenses
`rent 8000 on 1st every month` sets up a rule that auto-posts each cycle. Salary, subscriptions, EMIs — set
once, tracked forever.

### 📊 Web dashboard
Sign in with Google at **[blipko.lol](https://blipko.lol)** for the full picture: animated overview KPIs,
income-vs-spending and per-bucket trends, category breakdowns, a filterable transaction list (expenses +
income tabs, CSV export), category & per-category-limit editing, recurring management, and all your settings.

---

## Commands

| Command | What it does |
|---|---|
| `/start` | Link this chat to your Blipko account |
| `/status` | Budget health this cycle + safe daily spend |
| `/report` | This cycle's summary and your biggest leaks |
| `/recurring` | Manage repeating income/expenses |
| `/boxes` | Savings boxes and progress toward their targets |
| `/settings` | Change your reminder intensity and income |
| `/help` | Full guide to everything the bot can do |
| `undo` | Remove your last entry |
| *(just ask)* | "how much on groceries?", "can I afford X?", "biggest expense?", "what can you do?" |

---

## Screenshots

<div align="center">

![Category](web/public/blipko.category.landing.main.png)
![Analytics](web/public/blipko.dashboard.category.overview.landing.main.webp)
![Overview](web/public/blipko.dashboard.overview.landing.main.webp)
![Telegram](web/public/blipko.telegram.landing.main.png)


</div>

---

## Tech stack

| Layer | Tech |
|---|---|
| Backend | Node.js + Express, TypeScript (strict, Clean Architecture) |
| Database | PostgreSQL via Prisma (hosted on Railway) |
| AI parsing | OpenAI `gpt-6-luna` (primary) → Gemini 2.5 Flash (fallback), structured output |
| Assistant | OpenAI tool-calling assistant over pre-computed data tools |
| Voice | Sarvam Saaras v4 speech-to-text in English translation mode |
| Messaging | Telegram Bot API (webhook) |
| Scheduler | Railway bot timer with GitHub Actions backup |
| Web | Next.js 16 (App Router) + React 19, NextAuth v5 (Google), Server Actions |
| Tests | Vitest (unit) + Playwright (API/E2E) |

---

## Architecture

Two runtimes share one `prisma/schema.prisma`. The backend follows Clean Architecture; the web app talks to
the DB directly through Server Actions (no REST layer between them).

```
blipko/                  ← Backend: Express + Prisma (TypeScript, CommonJS)
  src/
    domain/              ← Entities, repository & service interfaces (no outer imports)
    application/         ← Use cases + message processors (the business logic)
    data/                ← Prisma repositories, AI parsers, Telegram + Sarvam services
    presentation/        ← Express routes + Telegram webhook controller
  prisma/                ← Shared schema, migrations, seed
└── web/                 ← Frontend: Next.js dashboard (Server Actions)
```

**Message flow**

```
Telegram → TelegramWebhookController → ProcessIncomingMessageUseCase
  1. ensureUserExists (+ link Telegram ↔ web account)
  2. load recent conversation history
  3. pre-parse processors (no AI): button callbacks, /status, /report, /boxes,
     /recurring, /settings, /help, undo
  4. AI parse → ParsedData { intent, amount, category, bucket, confidence, … }
  5. a clear spend or income is logged on the fast path; anything else —
     a question, a correction, ambiguity — escalates to the assistant
```

Two lanes, on purpose. Logging `chai 30` should cost one cheap call and land in about a second, so it never
waits on a reasoning model. Everything conversational goes to the assistant, which has the user's real data in
front of it. With the assistant lane switched off, the deterministic intent processors handle those cases as
before.

Low-confidence parses ask you to confirm the bucket with inline buttons; assistant-proposed changes ask you to
confirm the change itself. Each Telegram update ID is recorded in the same transaction as its financial changes.
If processing fails, Telegram can retry the update. Replies are queued until delivered, so a retry
after a failed send only delivers the outstanding replies. If Telegram accepts a reply but the
connection drops before confirmation, the reply can appear twice. The ledger entry stays unique.

---

## Local development

### Prerequisites
- Node.js 20+ and **pnpm**
- A PostgreSQL database URL
- Telegram bot token (from [@BotFather](https://t.me/BotFather))
- OpenAI and Gemini API keys (both required at boot)
- Optional: Sarvam key for voice notes

### 1 · Install
```bash
git clone https://github.com/square-story/blipko.git
cd blipko
pnpm install
```

### 2 · Configure
```bash
cp .env.example .env
# Required: DATABASE_URL, OPENAI_API_KEY, GEMINI_API_KEY,
#           TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET
# Optional: SARVAM_API_KEY (voice), WEB_APP_URL, PORT, CRON_SECRET
```

The bot exits at boot if a required key is blank — better than discovering it on the first message.

The OpenAI assistant answers questions and proposes changes for confirmation.

### 3 · Database
```bash
pnpm prisma:migrate     # apply migrations
pnpm prisma:generate    # generate the client
pnpm db:seed            # seed the system category taxonomy
```

### 4 · Run
```bash
pnpm dev                # backend (ts-node-dev) on $PORT
cd web && pnpm dev      # dashboard on :3000
```

### 5 · Point Telegram at your local bot
```bash
ngrok http <PORT>
WEBHOOK_URL=https://<your-ngrok>.ngrok.app pnpm webhook:set
# registers https://<ngrok>/api/webhooks/telegram with your secret token
```

The dashboard needs its own env — copy `web/.env.example` → `web/.env.local` and fill in `AUTH_SECRET`,
`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and `DATABASE_URL`.

---

## Testing

```bash
pnpm test:unit          # Vitest unit tests (processors, budget math, agents)
pnpm test               # Playwright API/E2E suite (auto-starts the server)
pnpm lint               # ESLint
# Run against a migrated, disposable local PostgreSQL database
BLIPKO_TEST_DATABASE_URL="$DATABASE_URL" pnpm exec vitest run src/presentation/controllers/TelegramDelivery.spec.ts
```

---

## Deployment

Deployed on **Railway** as two services (backend + Next.js web) plus a managed PostgreSQL instance, all on one
schema. The backend's pre-deploy step runs `prisma migrate deploy`; the web build syncs the shared schema
before generating its Prisma client. Live at **[blipko.lol](https://blipko.lol)**.

---

## Roadmap

- **Weekly habit tracking** — weekly budgets and urgency nudges for high-frequency habits (coffee, eating out)
  to break the "small daily dose" spend pattern.

---

## License & author

MIT — see [LICENSE](LICENSE). Built by **[Mohammed Sadik](https://sadik.is-a.dev)**.

### AI usage controls

`AI_DAILY_MESSAGE_LIMIT` defaults to 50 distinct AI-assisted Telegram updates per
account per UTC day. Set it to 0 to disable AI. Voice and its parsed text share a
slot. The slot is reserved before a provider call and stays used on provider
failure. Telegram retries reuse it. Deterministic commands and remembered typed
expenses bypass this quota. The database keeps only the latest active day's
update keys for each account.

The dashboard shows credits used, credits left and the next reset in the
account's timezone. **Settings → Usage** also shows the current UTC day's
reported input and output tokens. Tokens are informational. The quota counts
messages. Token totals start after deployment and exclude voice transcription.

Apply the Prisma migrations and restart the bot before deploying the web UI.
On startup, the bot publishes its configured daily limit to the shared database.
The web service needs no second quota setting. If the bot has never published
a limit, the card reports that usage is unavailable. Check the bot startup logs
and database connection if that persists.

Monitor `ai.quota` for blocked updates and `ai.usage` for each provider response.
Set `AI_TOKEN_RATES_USD` to a JSON object keyed by model name. Each value has
numeric `input` and `output` rates in USD per million tokens. Voice uses
`AI_VOICE_USD_PER_MINUTE` and the duration Telegram reports. Missing prices or
usage produce a null estimate. Sum `estimatedUsd` by user and model for an
estimate. An update can involve several calls, and estimates exclude provider
discounts and unreported usage. Use provider billing controls for a hard spend cap.

### Owner dashboard

Blipko uses the existing Google session and a single server-side owner ID.
`/admin` and every admin mutation deny access when `ADMIN_USER_ID` is missing
or does not match the signed-in account. No payment setup is required.

1. Apply migrations with `pnpm exec prisma migrate deploy` from the repository
   root. Regenerate both clients with `pnpm exec prisma generate` and
   `pnpm --dir web postinstall`. Deploy the bot and web app against the same
   migrated database.
2. Sign in with your Google account. Copy your internal `User.id` from
   `user.id` at `/api/auth/session` while signed in. For a database lookup,
   run `SELECT id FROM "User" WHERE email = 'your-email@example.com';`.
   Set that exact ID as `ADMIN_USER_ID` on the **web** service, then restart it.
   The profile menu will show **Admin**. Open `/admin` and verify a second
   account sees a 404. Removing the variable and restarting disables access.
3. Optionally set `ADMIN_BACKEND_URL` on the **web** service to the trusted
   backend origin for the live `/health` check. It checks HTTP availability.
   The other health indicators use job runs, provider calls and queued replies.
4. To enable Telegram alerts, start the bot from your private chat, verify the
   linked account, and look up its `telegramId` in the database. Set
   `ADMIN_TELEGRAM_CHAT_ID` on the **bot** service to this positive numeric
   chat ID. Set `WEB_APP_URL` to the dashboard origin and restart the bot.
   Configure the model and voice rates above for cost monitoring.

**Daily operation**

- Overview and AI & usage use UTC dates. Daily activity includes opening the
  dashboard, a processed Telegram interaction or a reserved AI credit. History
  begins when tracking is deployed. Transaction counts use transaction dates,
  including imports and recurring entries. Missing provider prices are excluded.
- Users can be suspended, reactivated, disconnected from Telegram or given a
  24-hour credit override. Suspension signs the user out and pauses their
  Telegram and scheduled processing. Disconnect clears pending replies and link
  tokens. Neither operation deletes financial records. Changes require a
  reason and create an audit record. Omit customer details from the reason.
- Settings can override the bot's default daily allowance. Blank restores the
  configured default. Zero pauses AI even for accounts with a temporary override.
  Pausing reminders covers budget nudges, cycle reports and savings alerts.
  Recurring entries continue to run.
- Telegram alerts cover webhook errors, failed jobs, no cleanup run for 90
  minutes, replies pending over 15 minutes, three or more failed provider calls
  in an hour and the optional daily USD threshold. A missing cleanup triggers
  one notification until another cleanup runs. Other alerts are limited to one
  per type per hour. Alerts depend on the bot, database and Telegram
  being available. Use external uptime monitoring for complete outages.
- In Railway production (`RAILWAY_ENVIRONMENT_NAME=production`), the bot checks
  for due jobs on startup and every minute. The bot and scheduled GitHub Actions
  requests share a 20-minute database claim. A restart cannot replay the same
  batch. The watchdog checks actual cleanup runs separately every 10 minutes.
- Use the workflow link in System health to trigger an immediate manual tick.
  It respects time windows and existing deduplication. Per-user failures appear
  in the job history even when the rest of a batch finishes.
- Cleanup removes provider call and job records after 100 days. Account deletion
  cascades to activity, controls, usage and associated admin changes.

For an end-to-end check use a disposable, migrated local database whose name
starts with `blipko_admin_`. Point `DATABASE_URL` at it and run
`ADMIN_USER_ID=local-owner RUN_ADMIN_DB_TEST=1 pnpm test:e2e:web admin.spec.ts`.
This test creates its own sessions and changes global settings in the test database.
