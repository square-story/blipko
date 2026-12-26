import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { parseCsv } from "../../web/src/lib/import/csv";
import { randomUUID } from "node:crypto";

const requireWeb = createRequire(`${process.cwd()}/web/package.json`);
const { PrismaClient } = requireWeb("@prisma/client");
const db = new PrismaClient();
let userId: string;
const token = randomUUID();

async function chooseDate(
  page: import("@playwright/test").Page,
  label: string,
  value: string,
) {
  const [year, month, day] = value.split("-").map(Number);
  await page.getByRole("button", { name: label, exact: true }).click();
  const calendar = page.getByRole("dialog").last();
  const delta =
    (year - new Date().getFullYear()) * 12 + month - 1 - new Date().getMonth();
  const direction = delta < 0 ? "Previous" : "Next";
  for (let i = 0; i < Math.abs(delta); i++) {
    await calendar
      .getByRole("button", {
        name: new RegExp(`Go to the ${direction} Month`, "i"),
      })
      .click();
  }
  const monthName = new Date(year, month - 1, 1).toLocaleString("en-US", {
    month: "long",
  });
  const suffix =
    day % 10 === 1 && day !== 11
      ? "st"
      : day % 10 === 2 && day !== 12
        ? "nd"
        : day % 10 === 3 && day !== 13
          ? "rd"
          : "th";
  await calendar
    .getByRole("button", {
      name: new RegExp(`${monthName} ${day}${suffix}, ${year}`),
    })
    .click();
}

test.beforeAll(async () => {
  // A real database session exercises auth and server actions without an OAuth
  // bypass in the application. Every write belongs to this disposable user.
  const user = await db.user.create({
    data: {
      name: "Dashboard E2E",
      email: `dashboard-e2e-${token}@example.invalid`,
      hasOnboarded: true,
      monthlyIncome: 30000,
      timezone: "Asia/Kolkata",
      createdAt: new Date("2026-01-01"),
      budgetConfig: { create: {} },
      categories: { create: { name: "E2E Groceries", bucket: "NEEDS" } },
      sessions: {
        create: {
          sessionToken: token,
          expires: new Date(Date.now() + 3_600_000),
        },
      },
    },
  });
  userId = user.id;
});

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([
    {
      name: "authjs.session-token",
      value: token,
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
});

test.afterAll(async () => {
  if (userId) await db.user.delete({ where: { id: userId } });
  await db.$disconnect();
});

test("navigation, empty state, and accessible controls", async ({ page }) => {
  const duplicateKeyErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("same key"))
      duplicateKeyErrors.push(message.text());
  });
  await page.goto("/dashboard/expenses");
  await expect(page.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  const active = page.locator('aside nav a[aria-current="page"]');
  await expect(active).toHaveCount(1);
  await expect(active).toContainText("Transactions");
  await expect(
    page.getByRole("button", { name: "Collapse sidebar", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/transactions.*type=expense/);
  await page.goto("/dashboard/income");
  await expect(page).toHaveURL(/transactions.*type=income/);
  await expect(active).toHaveCount(1);
  await expect(active).toContainText("Transactions");
  await page.goto("/dashboard/transactions");
  await page.getByRole("tab", { name: "Expenses", exact: true }).click();
  await expect(page).toHaveURL(/transactions\?type=expense/);
  await page.getByRole("tab", { name: "All", exact: true }).click();
  await expect(page).toHaveURL("/dashboard/transactions");
  await page.getByRole("combobox", { name: "Bucket" }).first().click();
  await page.getByRole("option", { name: "Needs", exact: true }).click();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/bucket=NEEDS/);
  const controlHeights = await Promise.all(
    [
      page.getByRole("searchbox", { name: "Search" }).first(),
      page.getByRole("button", { name: "From", exact: true }).first(),
      page.getByRole("button", { name: "To", exact: true }).first(),
      page.getByRole("combobox", { name: "Category" }).first(),
      page.getByRole("combobox", { name: "Bucket" }).first(),
      page.getByRole("button", { name: "Apply filters" }),
      page.getByRole("link", { name: /Clear filters/ }),
    ].map((control) =>
      control.evaluate((element) =>
        Math.round(element.getBoundingClientRect().height),
      ),
    ),
  );
  expect(new Set(controlHeights).size).toBe(1);
  await page.goto("/dashboard");
  await expect(
    page.getByRole("link", { name: "Add Expense", exact: true }),
  ).toBeVisible();
  expect(duplicateKeyErrors).toEqual([]);
});

test("dashboard search opens settings and quick actions, typography persists", async ({
  page,
}) => {
  test.setTimeout(90000);
  const dialog = page.getByRole("dialog", { name: "Command Palette" });
  const search = async (term: string, label: string) => {
    await page.getByRole("button", { name: "Search dashboard" }).click();
    const input = dialog.getByRole("combobox");
    await expect(input).toHaveValue("");
    await input.fill(term);
    await dialog.getByRole("option", { name: label, exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  await page.goto("/dashboard");
  await search("font size", "Appearance");
  await expect(page).toHaveURL("/dashboard/account#appearance", {
    timeout: 15000,
  });
  const font = page.getByRole("combobox", { name: "Font", exact: true });
  const size = (n: number) =>
    page.getByRole("radio", { name: n + "%", exact: true });
  await expect(font).toBeInViewport();
  await expect(font).toHaveText("System default");
  await expect(size(100)).toBeChecked();
  await font.click();
  await page.getByRole("option", { name: "OpenMono Regular" }).click();
  await size(120).click();
  const readFont = () =>
    db.user.findUnique({
      where: { id: userId },
      select: { openMono: true, dashboardFontSize: true },
    });
  await expect
    .poll(readFont)
    .toEqual({ openMono: true, dashboardFontSize: 120 });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.reload();
  await expect(size(120)).toBeChecked();
  await expect(font).toHaveCSS("font-family", /^OpenMono/);
  await expect(font).toHaveCSS("font-weight", "400");
  await expect(font).toHaveCSS("font-size", "16.8px");
  expect(
    await page.evaluate(
      async () => (await document.fonts.load("400 16px OpenMono")).length,
    ),
  ).toBeGreaterThan(0);
  await expect(size(120)).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await search("tokens", "AI usage and credits");
  await expect(page.getByRole("region", { name: "AI usage" })).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("font-family", /^OpenMono/);
  await search("openmono", "Appearance");
  await expect(font).toBeInViewport();
  await font.click();
  await page.getByRole("option", { name: "System default" }).click();
  await size(100).click();
  await expect
    .poll(readFont)
    .toEqual({ openMono: false, dashboardFontSize: 100 });
  await expect(font).toHaveCSS("font-size", "14px");
  await expect(font).not.toHaveCSS("font-family", /OpenMono/);
  await search("payday", "Budget and payday");
  await expect(page.locator("#budget")).toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/dashboard/transactions");
  for (const kind of ["expense", "expense", "income"]) {
    await search("add " + kind, "Add " + kind);
    const editor = page.getByRole("dialog", {
      name: new RegExp("Add " + kind, "i"),
    });
    await expect(editor).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
  }
});

test("create expense and income, reload, search, and verify persisted records", async ({
  page,
}) => {
  await page.goto("/dashboard/expenses");
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Expense", exact: true }).click();
  const expenseDialog = page.getByRole("dialog", { name: "Add Expense" });
  await expenseDialog.getByLabel("Amount", { exact: true }).fill("321.45");
  await expenseDialog
    .getByLabel("Note (Optional)")
    .fill("E2E fresh vegetables");
  await expenseDialog
    .getByRole("button", { name: "Add Expense", exact: true })
    .click();
  await expect(expenseDialog).not.toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("cell", { name: "E2E fresh vegetables", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      db.expense.count({
        where: {
          userId,
          note: "E2E fresh vegetables",
          amount: "321.45",
          isDeleted: false,
        },
      }),
    )
    .toBe(1);
  await page
    .getByRole("button", { name: "Search dashboard", exact: true })
    .click();
  const palette = page.getByRole("dialog", { name: "Command Palette" });
  await palette.getByRole("combobox").fill("fresh vegetables");
  await palette.getByRole("option", { name: /E2E fresh vegetables/ }).click();
  await expect(page).toHaveURL(/search=fresh(?:%20|\+)vegetables/);
  await expect(
    page.getByRole("cell", { name: "E2E fresh vegetables", exact: true }),
  ).toBeVisible();

  await page.goto("/dashboard/income");
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Income", exact: true }).click();
  const incomeDialog = page.getByRole("dialog", { name: "Add Income" });
  await incomeDialog.getByLabel("Amount", { exact: true }).fill("2500");
  await incomeDialog
    .getByLabel("Note (Optional)")
    .fill("E2E freelance payment");
  await incomeDialog
    .getByRole("button", { name: "Add Income", exact: true })
    .click();
  await expect(incomeDialog).not.toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("cell", { name: "E2E freelance payment", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      db.income.count({
        where: {
          userId,
          note: "E2E freelance payment",
          amount: "2500",
          isDeleted: false,
        },
      }),
    )
    .toBe(1);
});

test("historical categories, import format, and marketing actions", async ({
  page,
}) => {
  await page.goto("/dashboard/analytics?tab=categories");
  const cycle = page.getByLabel("Category budget cycle");
  await expect(cycle).toBeVisible();
  const currentCycle = new URL(page.url()).searchParams.get("categoryCycle");
  await cycle.click();
  const options = page.getByRole("option");
  expect(await options.count()).toBeGreaterThan(1);
  const nextLabel = await options.nth(1).textContent();
  await options.nth(1).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("categoryCycle"))
    .not.toBe(currentCycle);
  await page.reload();
  await expect(cycle).toContainText(nextLabel || "");
  await page.goto("/dashboard/import");
  await expect(page).toHaveURL(/dashboard\/account\/data/);
  await expect(page.getByLabel("CSV format example")).toContainText(
    "Date,Description,Debit,Credit",
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download sample CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("statement-template.csv");
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Start Telegram Bot" }),
  ).toHaveAttribute("href", /^https:\/\/t\.me\//);
  await expect(
    page.getByRole("button", { name: "Use light theme", exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Use dark theme", exact: true }),
  ).toHaveCount(1);
});

test("UPI statement import extracts and lets the user correct payees", async ({
  page,
}) => {
  await page.goto("/dashboard/account/data");
  await page.locator('input[type="file"]').setInputFiles({
    name: "bank-statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Statement of account from,01/11/2026,to,30/11/2026\n" +
        "Sl. No.,Tran Date,Particulars,Value Date,Tran Type,Cheque Details,Withdrawal,Deposit,Balance Amount\n" +
        "1,01/11/2026,UPIOUT/667155324819/mahima.general1@fbl/UP/0742,01/11/2026,UPI,,140.00,,48219.84\n" +
        "2,02/11/2026,UPI IN/667155324820/rahul.k@okaxis/UPI/0000,02/11/2026,UPI,,,500.00,48719.84\n" +
        "3,03/11/2026,UPIOUT/667155324821/shop@upi/UPI/5411,03/11/2026,UPI,,80.00,,48639.84",
    ),
  });
  const payeeOne = page.getByRole("textbox", { name: "Payee 1" });
  const payeeTwo = page.getByRole("textbox", { name: "Payee 2" });
  await expect(payeeOne).toHaveValue("Mahima General");
  await expect(payeeTwo).toHaveValue("Rahul K");
  await expect(page.getByText("E2E Groceries", { exact: false })).toBeVisible();
  await expect(page.getByRole("combobox").first()).toContainText(
    "Uncategorised",
  );
  await payeeOne.fill("Mahima Store");
  await expect(payeeTwo).toHaveValue("Rahul K");
});

test("recurring schedules persist weekly, yearly, and month-end settings", async ({
  page,
}) => {
  await page.goto("/dashboard/recurring");
  const add = async (note: string) => {
    await page
      .getByRole("button", { name: "Add Recurring", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Add Recurring Item" });
    await dialog.getByLabel("Amount", { exact: true }).fill("125");
    await dialog.getByLabel("Note (Optional)").fill(note);
    return dialog;
  };
  let dialog = await add("E2E weekly");
  await dialog
    .getByRole("combobox", { name: "Frequency", exact: true })
    .click();
  await page.getByRole("option", { name: "Weekly", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Weekday", exact: true }).click();
  await page.getByRole("option", { name: "Friday", exact: true }).click();
  await dialog.getByRole("button", { name: "Add Item", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect
    .poll(async () =>
      db.recurringRule.count({
        where: {
          userId,
          note: "E2E weekly",
          frequency: "WEEKLY",
          dayOfWeek: 5,
        },
      }),
    )
    .toBe(1);

  dialog = await add("E2E yearly");
  await dialog
    .getByRole("combobox", { name: "Frequency", exact: true })
    .click();
  await page.getByRole("option", { name: "Yearly", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Month", exact: true }).click();
  await page.getByRole("option", { name: "February", exact: true }).click();
  await dialog.getByLabel("Day of Month (1–31)").fill("29");
  await dialog.getByRole("button", { name: "Add Item", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect
    .poll(async () =>
      db.recurringRule.count({
        where: {
          userId,
          note: "E2E yearly",
          frequency: "YEARLY",
          monthOfYear: 2,
          dayOfMonth: 29,
        },
      }),
    )
    .toBe(1);

  dialog = await add("E2E month-end");
  await dialog.getByRole("combobox", { name: "When", exact: true }).click();
  await page
    .getByRole("option", { name: "Last day of month", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Add Item", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Last day of each month", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Every Friday", { exact: true })).toBeVisible();
  await expect
    .poll(async () =>
      db.recurringRule.count({
        where: {
          userId,
          note: "E2E month-end",
          frequency: "MONTHLY",
          isMonthEnd: true,
        },
      }),
    )
    .toBe(1);
});

test("Settings exports the mixed ledger on the account’s local date and import recognizes both rows", async ({
  page,
}) => {
  // 00:15 in Kolkata on April 9, still April 8 in UTC.
  const date = new Date("2026-04-08T18:45:00Z");
  const note = 'Market, "April"';
  await db.expense.create({
    data: {
      userId,
      date,
      amount: 43.5,
      bucket: "NEEDS",
      note,
      rawText: note,
      confidence: 1,
    },
  });
  await db.income.create({
    data: {
      userId,
      date,
      amount: 275,
      note: "April refund",
      rawText: "April refund",
      confidence: 1,
    },
  });
  await page.goto("/dashboard/transactions");
  await expect(page.getByText(note, { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText("April refund", { exact: true }).first(),
  ).toBeVisible();
  await page.goto("/dashboard/account/data");
  const downloadRows = async () => {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download transactions CSV" }).click(),
    ]);
    const bytes = await readFile((await file.path())!);
    return { bytes, rows: parseCsv(bytes.toString("utf8")) };
  };
  const all = await downloadRows();
  expect(all.rows[0]).toEqual([
    "Date",
    "Description",
    "Debit",
    "Credit",
    "Category",
    "Bucket",
    "Source",
  ]);
  expect(
    all.rows.some(
      (row) =>
        row[0] === "2026-04-09" &&
        row[1] === note &&
        Number(row[2]) === 43.5 &&
        row[3] === "",
    ),
  ).toBe(true);
  expect(
    all.rows.some(
      (row) =>
        row[0] === "2026-04-09" &&
        row[1] === "April refund" &&
        row[2] === "" &&
        Number(row[3]) === 275,
    ),
  ).toBe(true);
  await page.locator("input[type=file]").setInputFiles({
    name: "export.csv",
    mimeType: "text/csv",
    buffer: all.bytes,
  });
  await expect(page.getByText("Already logged?", { exact: true })).toHaveCount(
    all.rows.length - 1,
  );
  await page.getByRole("combobox", { name: "Transaction type" }).click();
  await page.getByRole("option", { name: "Income", exact: true }).click();
  await expect(
    page.getByText(/\d+ transactions? · \d+ income · 0 expenses/),
  ).toBeVisible();
  await chooseDate(page, "From date", "2026-04-09");
  await chooseDate(page, "To date", "2026-04-09");
  await expect(
    page.getByText("1 transaction · 1 income · 0 expenses", { exact: true }),
  ).toBeVisible();
  const filtered = await downloadRows();
  expect(filtered.rows.map((row) => row[1])).toEqual([
    "Description",
    "April refund",
  ]);
});

test("mixed ledger pages stay stable across tied dates on mobile", async ({
  page,
}) => {
  const date = new Date("2026-03-10T12:00:00Z");
  const common = (i: number) => ({
    userId,
    date,
    amount: i + 1,
    note: `Pagination fixture ${i}`,
    rawText: "Pagination fixture",
    confidence: 1,
  });
  await db.expense.createMany({
    data: Array.from({ length: 7 }, (_, i) => ({
      ...common(i),
      bucket: "NEEDS",
    })),
  });
  await db.income.createMany({
    data: Array.from({ length: 6 }, (_, i) => common(i + 7)),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    "/dashboard/transactions?search=Pagination+fixture&perPage=10",
  );
  await expect(
    page.getByRole("list", { name: "Transactions", exact: true }),
  ).toBeVisible();
  const visibleNotes = page.getByText(/^Pagination fixture \d+$/);
  await expect(visibleNotes.first()).toBeVisible();
  const first = await visibleNotes.allTextContents();
  expect(first.length).toBe(10);
  await page.getByRole("button", { name: "Go to next page" }).click();
  await expect(visibleNotes).toHaveCount(3);
  expect(
    new Set([...first, ...(await visibleNotes.allTextContents())]).size,
  ).toBe(13);
  await page.reload();
  await expect(visibleNotes).toHaveCount(3);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("correct and restore an individual transaction", async ({ page }) => {
  const entry = await db.expense.create({
    data: {
      userId,
      amount: 42,
      bucket: "NEEDS",
      rawText: "UndoFixture",
      note: "UndoFixture",
      confidence: 1,
    },
  });
  await page.goto("/dashboard/transactions?search=UndoFixture");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(
    page.getByRole("dialog").getByText("Category", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByText("UndoFixture", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("UndoFixture", { exact: true })).toBeVisible();
  expect(
    (await db.expense.findUniqueOrThrow({ where: { id: entry.id } })).isDeleted,
  ).toBe(false);
});

test("Transactions opens CSV tools and keeps the current search", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/dashboard/transactions?search=Coffee");
  await page.getByRole("link", { name: "Import CSV", exact: true }).click();
  const tools = page.getByRole("region", { name: "CSV tools" });
  await expect(
    tools.getByText(/Drop or choose a bank statement/),
  ).toBeVisible();
  await page.getByRole("link", { name: "Export CSV", exact: true }).click();
  await expect(
    tools.getByRole("button", { name: "Download transactions CSV" }),
  ).toBeVisible();
  await tools.getByRole("link", { name: "Close CSV tools" }).click();
  await expect(tools).toBeHidden();
  await expect(page.getByRole("searchbox", { name: "Search" })).toHaveValue(
    "Coffee",
  );
});
