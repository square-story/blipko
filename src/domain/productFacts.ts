// What Blipko is, told to users through the assistant.
//
// This is the product's equivalent of the grounding contract on the money
// tools: the assistant answers "what can you do?" from THIS file, never from
// what the model happens to remember about budgeting apps. A feature described
// here that does not exist is a hallucination with a longer half-life than a
// wrong number — the user acts on it and finds nothing.
//
// KEEP IN SYNC WITH THE CODE, not with README.md. The README currently
// describes an in-chat onboarding wizard that ConnectAccountProcessor replaced
// with a dashboard hand-off, which is exactly the kind of drift this file
// exists to keep out of the model's mouth.
//
// The dashboard URL is passed in rather than written here so it can never
// disagree with env.WEB_APP_URL.

export interface ProductFeature {
  name: string;
  what: string;
  // Why a user cares. The assistant is asked "how does this help me?" more
  // often than "what does this do?".
  why: string;
}

export interface ProductCommand {
  command: string;
  what: string;
}

export interface ProductFacts {
  whatItIs: string;
  howLoggingWorks: string;
  features: ProductFeature[];
  commands: ProductCommand[];
  dashboard: { url: string; whatItIsFor: string; howToConnect: string };
  dataHandling: string[];
  creator: { name: string; site: string; license: string };
}

export function buildProductFacts(dashboardUrl: string): ProductFacts {
  return {
    whatItIs:
      "Blipko is a personal budget tracker you use by chatting. You text what you spend in plain language and it sorts it into a 50/30/20 budget, tracks what's left, and answers questions about your money. There is no app to install and no forms to fill in.",

    howLoggingWorks:
      'Send what you spent the way you would say it — "chai 30", "auto 80 office", "petrol 500 koduthu". It reads English, Hindi, Hinglish, Malayalam and Manglish, including code-mixed. Voice notes work too: they are transcribed and logged the same way. If the category or bucket is unclear it asks before saving rather than guessing.',

    features: [
      {
        name: "Conversational logging",
        what: "Log a spend by texting or sending a voice note, in everyday mixed-language phrasing.",
        why: "The reason most budgeting apps fail is friction — opening an app and tapping through forms. Texting takes a second, so the habit actually survives past week two.",
      },
      {
        name: "Carry forward at cycle start",
        what: "On the first day of a new cycle Blipko asks what to do with last cycle's leftover: move it to savings (optionally into a box), or carry it in as an opening balance that widens this cycle's budget. You can answer in chat or on the dashboard, and can set a different amount than the one suggested.",
        why: "Leftover money used to quietly vanish at the cycle boundary — it was neither saved on purpose nor available to spend. Deciding once, at the moment it exists, is what turns an underspend into either real savings or a bigger, honest budget.",
      },
      {
        name: "50/30/20 budgeting on a payday cycle",
        what: "Every spend lands in Needs (50%), Wants (30%) or Savings (20%). The split is adjustable, and the cycle runs from your payday rather than the 1st.",
        why: "You see what is left in the pot that matters instead of one meaningless total, and the cycle lines up with when you actually get paid.",
      },
      {
        name: "Safe daily spend",
        what: "Shows what you can spend per day for the rest of the cycle without going over.",
        why: "Turns an abstract remaining balance into a decision you can act on today.",
      },
      {
        name: "Categories with monthly limits",
        what: "Spending groups break down into categories (Rent, Groceries, Eating Out, Fuel…), each able to carry its own monthly limit.",
        why: "Shows which specific habit is draining the month, not just that the month was expensive.",
      },
      {
        name: "Boxes — named savings goals",
        what: "Set money aside in named funds (a trip, an emergency fund) and track progress toward a target.",
        why: "Savings stop being a leftover and become a thing with a name and a finish line.",
      },
      {
        name: "End-of-cycle report",
        what: "On the first morning of a new cycle the bot sends last cycle's summary: spend per bucket against budget, the biggest movers versus the cycle before, categories well above their usual, how last cycle's suggestion went, and one thing to change next cycle.",
        why: "A summary that only lists numbers resets to zero every month. Checking last cycle's goal and naming one concrete change is what turns the report into progress.",
      },
      {
        name: "Clarity check",
        what: "After each cycle report, one tap rates how sure you are about where your money went.",
        why: "So Blipko can tell whether it is actually making things clearer.",
      },
      {
        name: "Balance check",
        what: "Send your real balance; Blipko compares it with what you logged since last time and shows what isn't accounted for, with one tap to log it.",
        why: "Unlogged small spends are the usual reason the bank balance surprises you.",
      },
      {
        name: "Statement import",
        what: "Upload your bank statement as a CSV under Settings → Data; Blipko adds the spends you didn't log, skips ones it already has, and leaves card-bill payments, cash withdrawals and incoming money unticked. An Undo button appears right after importing.",
        why: "Catches the purchases that never made it into chat.",
      },
      {
        name: "Recurring income and expenses",
        what: 'Set up repeating items once — "rent 8000 on 1st every month" — and they post themselves on schedule. The dashboard also supports weekly, yearly, and last-day-of-month schedules.',
        why: "Rent, salary, EMIs and subscriptions are the predictable bulk of a month; logging them by hand is the boring part.",
      },
      {
        name: "Ask anything about your money",
        what: "Free-form questions answered from your real data: how much on food, biggest expense, can you afford something, are you spending more than last cycle.",
        why: "Answers come from your actual records, so you get a number you can trust rather than a guess.",
      },
      {
        name: "Reminders you control",
        what: "Optional nudges as a bucket fills up. Four intensities set how many times a day the bot speaks: off, gentle (once, in the evening), aggressive (twice), relentless (three times, and it keeps repeating while a bucket is over 80%). The evening check-in warns when Wants will run out before payday at your pace, nudges you if you have logged no spending today, and flags subscriptions charging tomorrow.",
        why: "A warning before you overspend is worth more than a report afterwards — but only if you chose how loud it is. Off is the default.",
      },
      {
        name: "Income that knows what it is",
        what: "Income you log is filed under a category — salary, freelance, dividend, or a non-earning one like a refund, a reimbursement, money you lent being paid back, or a loan. Only earnings raise your budget; the rest is still recorded and still shows in your income total. If the bot files something wrongly, you can change the category on the dashboard.",
        why: "When a friend pays you back for lunch, that is not a raise. Counting it as income would widen your budget on money you already spent, so the same lunch would be paid for twice.",
      },
      {
        name: "Web dashboard",
        what: "Charts, trends, one searchable list of income and expenses, and all settings.",
        why: "Chat is best for capture and quick answers; the dashboard is where you review a month properly and change how things are set up.",
      },
      {
        name: "Privacy mode",
        what: "A toggle in the dashboard's top bar (also under Appearance in Account, and in the ⌘K menu) that blurs every amount on screen. Category names, dates and charts stay readable. Click any blurred figure to reveal it for a few seconds. It is remembered per device, not per account, and it is a dashboard feature — it does not change anything the bot says in chat.",
        why: "So the dashboard can be opened on a laptop in a cafe, or handed to someone, without every balance being readable over your shoulder.",
      },
    ],

    commands: [
      {
        command: "/status",
        what: "Budget health this cycle and safe daily spend, including what raised your budget and what did not.",
      },
      {
        command: "/report",
        what: "This cycle's summary and top spends.",
      },
      {
        command: "/balance",
        what: 'Send "balance 12400" with your total balance (bank + UPI + cash); Blipko checks it against what you logged since the last one. "/balance" alone shows what it should be now.',
      },
      {
        command: "/recurring",
        what: "See repeating income and expenses. A repeating income is filed under an income category, so a monthly reimbursement does not raise your budget.",
      },
      {
        command: "/boxes",
        what: "See savings boxes and progress toward targets.",
      },
      { command: "/settings", what: "Change reminder intensity and income." },
      { command: "/help", what: "Full guide to what the bot can do." },
      { command: "undo", what: "Remove the last entry." },
      { command: "/start", what: "Link this chat to a Blipko account." },
    ],

    dashboard: {
      url: dashboardUrl,
      whatItIsFor:
        "Charts and trends, a combined transaction list, CSV export and bank statement import under Settings → Data, editing categories and their monthly limits, changing which category an income is filed under, adding one-off expenses and income, searching transaction notes, managing monthly, weekly, yearly and month-end recurring rules, and all settings including income and reminder intensity.",
      howToConnect:
        "Sign in on the dashboard, then tap Connect Telegram there to link this chat. Income and reminder settings are set up on the dashboard, not in chat. Categories do not have to be set up at all — the bot creates one the first time you spend on something, and the dashboard is where you rename them or give them a monthly limit.",
    },

    dataHandling: [
      "Statement files are read in your browser; only the transactions you import are saved.",
      "Your messages are read by an AI model so it can work out the amount and category — that means the text you send is processed by an AI provider.",
      "Your spending records live in your own Blipko account and are only ever used to answer your questions.",
      "Every number reported is calculated by the app from your records, not made up by the AI. The AI chooses which figures to look up; the maths is done in code.",
      "Reminders are off by default and you choose how insistent they are.",
      "Export everything Blipko stores about you as a file from the dashboard's Account page.",
      "Delete your account from the Account page — every expense, message and log is erased permanently.",
    ],

    creator: {
      name: "Mohammed Sadik",
      site: "https://sadik.is-a.dev",
      license: "Open source under the MIT licence.",
    },
  };
}
