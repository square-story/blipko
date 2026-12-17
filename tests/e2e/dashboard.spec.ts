import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const requireWeb = createRequire(`${process.cwd()}/web/package.json`);
const { PrismaClient } = requireWeb("@prisma/client");
const db = new PrismaClient();
let userId: string;
const token = randomUUID();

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
  await page.goto("/dashboard/expenses");
  await expect(page.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  const active = page.locator('aside nav a[aria-current="page"]');
  await expect(active).toHaveCount(1);
  await expect(active).toContainText("Transactions");
  await expect(
    page.getByRole("button", { name: "Collapse sidebar", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Income", exact: true }).click();
  await expect(active).toHaveCount(1);
  await expect(active).toContainText("Transactions");
  await page.goto("/dashboard");
  await expect(
    page.getByRole("link", { name: "Add Expense", exact: true }),
  ).toBeVisible();
});

test("create expense and income, reload, search, and verify persisted records", async ({
  page,
}) => {
  await page.goto("/dashboard/expenses");
  await page.getByRole("button", { name: "Add Expense", exact: true }).click();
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
  await page.getByRole("button", { name: "Add Income", exact: true }).click();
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
  const options = await cycle
    .locator("option")
    .evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value));
  expect(options.length).toBeGreaterThan(1);
  await cycle.selectOption(options[1]);
  await expect(page).toHaveURL(new RegExp(`categoryCycle=${options[1]}`));
  await page.reload();
  await expect(cycle).toHaveValue(options[1]);
  await page.goto("/dashboard/import");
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
