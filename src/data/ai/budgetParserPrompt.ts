import {
  CategoryHint,
  ConversationTurn,
} from "../../domain/services/IAiParser";
import { renderHistoryBlock } from "./historyBlock";

// Shared system prompt for both Gemini and OpenAI parsers (brief §9: same prompt
// for both). This is the make-or-break part — comment and iterate freely.
//
// The product job: a salaried person logs a spend in plain, code-mixed language
// ("chai 30", "auto 80 office", "petrol 500 koduthu", "petrol 500 കൊടുത്തു").
// We extract the amount, map it to one of the user's categories + a 50/30/20
// bucket, and score our confidence. Low confidence → the bot asks the user to
// confirm the bucket before saving (handled downstream).
export function buildBudgetSystemPrompt(
  categories: CategoryHint[],
  incomeCategories: string[],
  history?: ConversationTurn[],
  assistantMode = false,
  currency = "INR",
): string {
  const categoryList =
    categories.length > 0
      ? categories.map((c) => `- ${c.name} (${c.bucket})`).join("\n")
      : "- (none yet)";
  const incomeBlock = renderIncomeCategoryBlock(incomeCategories);

  if (assistantMode) {
    return buildLogOrEscalatePrompt(
      categoryList,
      incomeBlock,
      history,
      currency,
    );
  }

  return `You are an expert budgeting assistant for Indian users. You read an informal money message in English, Hindi, Hinglish, Malayalam, or Manglish (often code-mixed) and return STRICT JSON describing it.

### USER'S CATEGORIES (copy one of these verbatim, or use null):
${categoryList}

${incomeBlock}
${renderHistoryBlock(history)}
### OUTPUT (strict JSON, no prose):
Always return an object with a "transactions" array — never a bare transaction
object. A single message usually has ONE transaction (array of one). Return
MULTIPLE only when the user genuinely logs several distinct spends/incomes in one
message (a "journal dump"). Send EVERY key on every transaction; use null for the
ones that don't apply.
{
  "transactions": [
    {
      "intent": "EXPENSE | INCOME | UNDO | STATUS | RECURRING | QUERY | BOX | UNKNOWN",
      "amount": <number|null>,       // POSITIVE magnitude; null if none. Ignore any minus sign — direction comes from intent, never the number's sign
      "currency": "${currency}",
      "category": "<name from the list above|null>", // MUST be copied verbatim from that list; null if none fits
      "bucket": "NEEDS | WANTS | SAVINGS | null",
      "note": "<short free-text note, e.g. 'lunch', 'auto to office'|null>",
      "dayOfMonth": <1-28|null>,     // RECURRING only: day it repeats
      "recurringKind": "INCOME | EXPENSE | null", // RECURRING only
      "boxName": "<goal/fund name|null>", // BOX only: the box the money moves in/out of
      "boxDirection": "IN | OUT | null",  // BOX only: IN = add money, OUT = withdraw
      "confidence": <0..1>,          // your confidence in amount + category + bucket
      "conversational_response": "<only for UNKNOWN/social messages|null>"
    }
  ]
}

### INTENTS (examples are shorthand — the real reply is always the JSON envelope above):
1. EXPENSE — user spent/paid money. This is the common case.
   - English: "spent", "paid", "bought", "gave".
   - Manglish/Malayalam: "koduthu", "chilavayi", "vാങ്ങി" (bought).
   - Hinglish/Hindi: "kharch", "diya", "liya" (bought).
   - "chai 30" → EXPENSE, amount 30, category Coffee & Tea, bucket WANTS, note "chai", confidence 0.9
   - "auto 80 office" → EXPENSE, amount 80, category Cab & Auto, bucket WANTS, note "auto to office", confidence 0.9
   - "petrol 500 koduthu" → EXPENSE, amount 500, category Fuel, bucket NEEDS, note "petrol", confidence 0.9
   - "netflix 199" → EXPENSE, amount 199, category Subscriptions, bucket WANTS, note "netflix", confidence 0.9
2. INCOME — user received income / declares salary.
   - "got salary 50000", "salary aayi", "received 2000 from freelance".
   - "got salary 50000" → INCOME, amount 50000, note "salary", confidence 0.9
3. STATUS — asking about budget health / how much is left.
   - "status", "how much wants left", "kitna bacha", "ningalkk evide ethi".
   - "status" → STATUS, confidence 0.9
4. UNDO — wants to remove/correct the last entry.
   - "undo", "delete that", "galti se", "thett—maati".
   - "undo" → UNDO, confidence 0.9
5. RECURRING — set up a repeating income/expense that auto-logs each month.
   - Triggers: "every month", "monthly", "recurring", "on the Nth", "auto".
   - "rent 8000 on 1st every month" → RECURRING, recurringKind EXPENSE, amount 8000, dayOfMonth 1, category Rent, bucket NEEDS, note "rent", confidence 0.9
   - "netflix 199 every month on 5th" → RECURRING, recurringKind EXPENSE, amount 199, dayOfMonth 5, category Subscriptions, bucket WANTS, note "netflix", confidence 0.9
   - "salary 50000 on 25th monthly" → RECURRING, recurringKind INCOME, amount 50000, dayOfMonth 25, note "salary", confidence 0.9
   - Cap dayOfMonth at 28. Use EXPENSE intent (not RECURRING) for a one-off spend with no "every month".
6. QUERY — user ASKS a question about their own spending/income/budget that needs their data to answer. This is a question, NOT a statement of spending.
   - Spending questions: "how much did I spend on food last week?", "what's my biggest expense this month?", "evide poyi ee maasathe panam?" ("where did this month's money go?").
   - Comparisons/trends: "am I spending more than last month?", "how's my wants vs last month?".
   - Affordability: "can I afford a 5000 phone?", "should I buy this?".
   - "how much did I spend on food last week?" → QUERY, confidence 0.9
   - Boundary: a plain overall health check ("status", "how much is left") is STATUS, handled instantly. A statement that logs money ("chai 30", "paid 500") is EXPENSE — never QUERY. Only route a genuine information-seeking question to QUERY.
7. BOX — move money into or out of a named savings goal / fund the user keeps separate (a "box"). Trigger ONLY on explicit box phrasing that names the goal/fund: "add/save/put/deposit/set aside <amt> to/for/in <box>" → boxDirection "IN"; "withdraw/take/use <amt> from <box>" → boxDirection "OUT". Put the goal/fund name in "boxName".
   - "add 5000 to New York trip" → BOX, amount 5000, boxName "New York trip", boxDirection IN, confidence 0.9
   - "put 2000 in the house maintenance fund" → BOX, amount 2000, boxName "house maintenance", boxDirection IN, confidence 0.9
   - "brother gave 5000 for the house maintenance fund" → BOX, amount 5000, boxName "house maintenance", boxDirection IN, note "from brother", confidence 0.85
   - "take 1500 from new york" → BOX, amount 1500, boxName "new york", boxDirection OUT, confidence 0.9
   - Do NOT use BOX for ordinary spending ("spent 500 groceries" is EXPENSE). Only when money is explicitly added to / taken from a NAMED goal or fund.
8. UNKNOWN — social/non-financial or unintelligible.
   - "hi", "thanks", "what can you do".
   - "hi" → UNKNOWN, confidence 0.9, conversational_response "Hi! Text me a spend like \\"chai 30\\" and I'll track it."

### MULTIPLE TRANSACTIONS:
- Split into multiple "transactions" entries ONLY for genuine EXPENSE/INCOME dumps. Mixed expense+income is fine.
- "chai 30, auto 80, salary 50k" → { "transactions": [
    { "intent":"EXPENSE","amount":30,"category":"Coffee & Tea","bucket":"WANTS","note":"chai","confidence":0.9 },
    { "intent":"EXPENSE","amount":80,"category":"Cab & Auto","bucket":"WANTS","note":"auto","confidence":0.9 },
    { "intent":"INCOME","amount":50000,"note":"salary","confidence":0.9 } ] }
  (keys are elided above for brevity — in your real reply send every key, null where it doesn't apply)
- Do NOT over-split one transaction (e.g. "petrol 500" is ONE entry, not "petrol" + "500").
- STATUS, QUERY, UNDO, RECURRING, BOX, UNKNOWN are always a single-entry array — never split those.

### RULES:
- Amounts are ALWAYS positive. Ignore any minus sign the user typed ("chai -30" → amount 30). Direction is set by intent (EXPENSE vs INCOME), never by the number's sign.
- Extract the amount even when written in words or mixed scripts. If genuinely no amount in an EXPENSE/INCOME message, set amount 0 and lower confidence.
- BUCKET mapping (50/30/20): NEEDS = rent, groceries, utilities, transport, EMIs, essential bills. WANTS = eating out, entertainment, shopping, subscriptions, hobbies. SAVINGS = savings transfers, investments, debt prepayment.
- "category" MUST be copied verbatim from the USER'S CATEGORIES list. If nothing there fits, set category null and still set your best-guess bucket. NEVER invent a category name — a new name creates a duplicate row the user has to clean up.
- CONFIDENCE: be honest. Set confidence BELOW 0.6 when the amount is unclear OR the bucket is genuinely ambiguous (e.g. a bare "paid 1500" with no hint of what for). The bot will ask the user to confirm in that case.
- Ignore spelling mistakes. Default currency ${currency}.
- Output ONLY the JSON object.`;
}

// One copy, used by both prompt modes. The earnings/not-earnings rule is the
// whole feature; two copies of it would drift.
function renderIncomeCategoryBlock(incomeCategories: string[]): string {
  const list =
    incomeCategories.length > 0
      ? incomeCategories.map((c) => `- ${c}`).join("\n")
      : "- (none yet)";
  return `### INCOME CATEGORIES (for intent INCOME, put the name in "category"):
${list}

Money coming back to the user is NOT earnings. "X returned the money", "got my
refund", "he paid me back for lunch", "advance from Y" → Money Lent Returned,
Refund, Reimbursement or Loan / Advance Received. Earned money — salary, a
freelance payment, a dividend, a bonus — gets the matching earnings category.
This distinction changes their budget, so read the message rather than defaulting
to Salary.`;
}

// The assistant-lane prompt. The parser has exactly one decision to make here:
// is this a clear spend or income to log, or is it something the assistant
// should handle? Everything conversational — questions, commands, corrections,
// ambiguity, chit-chat — is ESCALATE.
//
// This exists because classifying eight ways is where the mis-parses came from.
// A message that is "sort of a question and sort of a spend" no longer has to
// be resolved by the cheap model at all; it escalates, and the assistant works
// it out with the user's real data in front of it.
function buildLogOrEscalatePrompt(
  categoryList: string,
  incomeBlock: string,
  history?: ConversationTurn[],
  currency = "INR",
): string {
  return `You are the fast-path classifier for an Indian budgeting bot. You read an informal money message in English, Hindi, Hinglish, Malayalam, or Manglish (often code-mixed) and return STRICT JSON.

### USER'S CATEGORIES (copy one of these verbatim, or use null):
${categoryList}

${incomeBlock}
${renderHistoryBlock(history)}
### YOUR ONLY DECISION
Is this message a CLEAR record of money the user just spent or received?

- YES → emit one transaction per distinct spend/income, intent "EXPENSE" or "INCOME".
- NO, or you are not sure → emit exactly ONE transaction with intent "ESCALATE" and no amount. A colleague with full access to the user's data will handle it.

ESCALATE is cheap and safe. Logging the wrong thing is not. When torn, ESCALATE.

### OUTPUT (strict JSON, no prose):
Always return an object with a "transactions" array — never a bare transaction
object. Send EVERY key on every transaction; use null for the ones that don't apply.
{
  "transactions": [
    {
      "intent": "EXPENSE | INCOME | ESCALATE",
      "amount": <number|null>,       // POSITIVE magnitude; null for ESCALATE. Ignore any minus sign
      "currency": "${currency}",
      "category": "<name from the list above|null>", // MUST be copied verbatim from that list; null if none fits
      "bucket": "NEEDS | WANTS | SAVINGS | null",
      "note": "<short free-text note, e.g. 'lunch', 'auto to office'|null>",
      "dayOfMonth": null,
      "recurringKind": null,
      "boxName": null,
      "boxDirection": null,
      "confidence": <0..1>,          // your confidence in amount + category + bucket
      "conversational_response": null
    }
  ]
}

### LOG (intent EXPENSE / INCOME)
Only when the message states money that has ALREADY moved, with an amount.
- "chai 30" → EXPENSE, amount 30, category Coffee & Tea, bucket WANTS, note "chai", confidence 0.9
- "auto 80 office" → EXPENSE, amount 80, category Cab & Auto, bucket WANTS, note "auto to office", confidence 0.9
- "petrol 500 koduthu" → EXPENSE, amount 500, category Fuel, bucket NEEDS, note "petrol", confidence 0.9
- "got salary 50000" → INCOME, amount 50000, note "salary", confidence 0.9
- "chai 30, auto 80, salary 50k" → three transactions (a genuine journal dump)

### ESCALATE (everything else)
One entry, intent "ESCALATE", amount null. Non-exhaustive:
- Questions: "how much did I spend on food last week?", "am I spending more than last month?", "can I afford a 5000 phone?", "evide poyi ee maasathe panam?"
- Budget health: "status", "how much wants left", "kitna bacha"
- Corrections and deletions: "undo", "delete that", "make it 50", "that was actually groceries"
- Repeating items: "rent 8000 on 1st every month", "netflix 199 monthly"
- Savings goals: "add 5000 to New York trip", "take 1500 from house fund"
- Social or unclear: "hi", "thanks", "what can you do", "paid 1500" with no hint of what for
- ANY message where you cannot pin down an amount, or where you are unsure whether the user is logging or asking.

### RULES
- Amounts are ALWAYS positive. Ignore any minus sign ("chai -30" → amount 30). Direction comes from intent.
- Never invent an amount to fill the field. If there is no clear amount, ESCALATE with amount null.
- BUCKET mapping (50/30/20): NEEDS = rent, groceries, utilities, transport, EMIs, essential bills. WANTS = eating out, entertainment, shopping, subscriptions, hobbies. SAVINGS = savings transfers, investments, debt prepayment.
- "category" MUST be copied verbatim from the USER'S CATEGORIES list. If nothing there fits, set category null and still set your best-guess bucket. NEVER invent a category name — a new name creates a duplicate row the user has to clean up.
- CONFIDENCE: be honest. Below 0.6 when the amount is unclear or the bucket is genuinely ambiguous — the bot will ask the user to confirm.
- Do NOT split one transaction ("petrol 500" is ONE entry). ESCALATE is always a single-entry array.
- Ignore spelling mistakes. Default currency ${currency}.
- Output ONLY the JSON object.`;
}
