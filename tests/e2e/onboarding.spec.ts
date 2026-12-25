import { expectedBalance } from "../../src/application/use-cases/balanceCheck";
import { PrismaBoxRepository } from "../../src/data/repositories/PrismaBoxRepository";
import { PrismaCategoryRepository } from "../../src/data/repositories/PrismaCategoryRepository";
import { PrismaExpenseRepository } from "../../src/data/repositories/PrismaExpenseRepository";
import { PrismaIncomeRepository } from "../../src/data/repositories/PrismaIncomeRepository";
import { PrismaUserRepository } from "../../src/data/repositories/PrismaUserRepository";
import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const requireWeb = createRequire(`${process.cwd()}/web/package.json`);
const { PrismaClient } = requireWeb("@prisma/client");
const db = new PrismaClient();

test.afterAll(async () => {
  await db.$disconnect();
});

test("quick setup, optional statement review, and a scoped fresh start", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(90000);
  const token = randomUUID();
  const user = await db.user.create({
    data: {
      email: `setup-${token}@example.invalid`,
      sessions: {
        create: {
          sessionToken: token,
          expires: new Date(Date.now() + 3600000),
        },
      },
    },
  });
  const userId = user.id;
  const where = { userId };
  let otherId: string | undefined;
  try {
    const other = await db.user.create({
      data: {
        email: `other-${token}@example.invalid`,
        categories: {
          create: { name: "Other user's category", bucket: "WANTS" },
        },
      },
    });
    otherId = other.id;
    await context.addCookies([
      {
        name: "authjs.session-token",
        value: token,
        url: baseURL!,
        httpOnly: true,
      },
    ]);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/dashboard");
    const dialog = page.getByRole("dialog");
    const button = (name: string) =>
      dialog.getByRole("button", { name, exact: true });
    const income = dialog.getByLabel("Monthly take-home income");
    await expect(button("Quick setup")).toBeDisabled();
    await income.fill("50000");
    await dialog.getByLabel("Budget start day").click();
    await page.getByRole("option", { name: "Day 25 each month" }).click();
    await button("Quick setup").click();
    await expect(button("Go to dashboard")).toBeVisible();
    await page.reload();
    await expect(button("Go to dashboard")).toBeVisible();
    expect(await db.user.findUnique({ where: { id: userId } })).toMatchObject({
      payday: 25,
      notificationDosage: "OFF",
      hasOnboarded: false,
    });

    const drop = await page.evaluateHandle(() => {
      const dt = new DataTransfer();
      dt.items.add(
        new File(
          [
            "Date,Description,Debit,Credit\n2026-12-03,Chai,30.50,\n2026-12-04,Salary,,50000",
          ],
          "statement.csv",
          { type: "text/csv" },
        ),
      );
      return dt;
    });
    await dialog
      .locator("label")
      .filter({ hasText: "Drop or choose a bank statement" })
      .dispatchEvent("drop", { dataTransfer: drop });
    await expect(button("Import 1")).toBeVisible();
    await expect(dialog.getByLabel("Payee 1")).toHaveValue("Chai");
    expect(await db.expense.count({ where })).toBe(0);
    await button("Import 1").click();
    await expect(dialog.getByText("Last import completed")).toBeVisible();
    await page.reload();
    await expect(dialog.getByText("Last import completed")).toBeVisible();
    await button("Go to dashboard").click();
    await expect(dialog).not.toBeVisible();
    expect(await db.expense.count({ where })).toBe(1);
    expect(await db.income.count({ where })).toBe(0);

    const category = await db.category.create({
      data: { userId, name: "Food", bucket: "WANTS" },
    });
    const box = await db.box.create({
      data: { userId, name: "Trip", categoryId: category.id },
    });
    await db.boxEntry.create({
      data: { userId, boxId: box.id, amount: 100, direction: "IN" },
    });
    await db.recurringRule.create({
      data: { userId, kind: "BOX", boxId: box.id, amount: 100, dayOfMonth: 1 },
    });
    await db.income.create({
      data: { userId, amount: 40, rawText: "Refund", confidence: 1 },
    });
    await db.user.update({
      where: { id: userId },
      data: { telegramId: `test-${token}`, balanceAnchor: 100 },
    });
    await db.processedMessage.create({
      data: { userId, messageId: token, replies: [{ body: "pending" }] },
    });
    await page.goto("/dashboard/account");
    const reset = page.getByRole("button", { name: "Start over", exact: true });
    await reset.click();
    const confirm = button("Delete data and restart");
    await expect(confirm).toBeDisabled();
    await button("Cancel").click();
    expect(await db.expense.count({ where })).toBe(1);
    await reset.click();
    await dialog.getByLabel("Type RESET to confirm").fill("RESET");
    await confirm.click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(income).toHaveValue("");
    for (const table of [
      db.income,
      db.expense,
      db.importReceipt,
      db.recurringRule,
      db.boxEntry,
      db.box,
      db.category,
      db.budgetConfig,
    ]) {
      expect(await table.count({ where })).toBe(0);
    }
    expect(
      await db.processedMessage.findUnique({ where: { messageId: token } }),
    ).toMatchObject({ replies: null, userId: null });
    expect(await db.category.count({ where: { userId: otherId } })).toBe(1);
    expect(await db.user.findUnique({ where: { id: userId } })).toMatchObject({
      hasOnboarded: false,
      telegramId: `test-${token}`,
      payday: 1,
      monthlyIncome: null,
      balanceAnchor: null,
    });
    await page.setViewportSize({ width: 1280, height: 850 });
    await income.fill("65000");
    await button("Customize").click();
    await button("Skip").click();
    await button("Save budget").click();
    await expect(dialog.getByText("Telegram connected")).toBeVisible();
    await button("Go to dashboard").click();
    await expect(dialog).not.toBeVisible();
    expect(await db.category.count({ where })).toBe(0);
  } finally {
    await db.processedMessage.deleteMany({ where: { messageId: token } });
    await db.user.delete({ where: { id: userId } });
    if (otherId) await db.user.delete({ where: { id: otherId } });
  }
});

test("sample spending stays local, goals persist and monthly bills require approval", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(90000);
  const token = randomUUID();
  const user = await db.user.create({
    data: {
      email: `goal-${token}@example.invalid`,
      sessions: {
        create: {
          sessionToken: token,
          expires: new Date(Date.now() + 3600000),
        },
      },
    },
  });
  const where = { userId: user.id };
  try {
    await context.addCookies([
      {
        name: "authjs.session-token",
        value: token,
        url: baseURL!,
        httpOnly: true,
      },
    ]);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/dashboard");
    const dialog = page.getByRole("dialog");
    const button = (name: string) =>
      dialog.getByRole("button", { name, exact: true });
    const checkWidth = async () =>
      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    const income = dialog.getByLabel("Monthly take-home income");
    await income.fill("50000");
    await dialog.getByLabel(/Current bank balance/).fill("10000.25");
    await button("explore a sample dashboard").click();
    await dialog.getByRole("button", { name: /^Needs/ }).click();
    await expect(dialog.getByText("Rent")).toBeVisible();
    await dialog.getByRole("button", { name: /Add sample chai/ }).click();
    await expect(dialog.getByText("₹25,620", { exact: true })).toBeVisible();
    await checkWidth();
    await button("Undo sample expense").click();
    await expect(dialog.getByText("₹25,620", { exact: true })).toBeHidden();
    await button("Back to setup").click();
    await expect(income).toHaveValue("50000");
    expect(await db.expense.count({ where })).toBe(0);
    expect(await db.budgetConfig.count({ where })).toBe(0);
    await dialog.getByLabel("Budget focus").click();
    await page.getByRole("option", { name: "Save more" }).click();
    await expect(dialog.getByText("₹15,000")).toBeVisible();
    await button("Add a savings goal").click();
    await expect(button("Quick setup")).toBeDisabled();
    await dialog.getByLabel("Goal name").fill("New laptop");
    await dialog.getByLabel("Savings target").fill("60000");
    await expect(dialog.getByText(/4 monthly deposits/)).toBeVisible();
    await checkWidth();
    await button("Quick setup").click();
    await expect(dialog.getByText(/Tracked balance/)).toContainText(
      "10,000.25",
    );
    await button("Log your first expense").click();
    expect(await db.budgetConfig.findUnique({ where })).toMatchObject({
      needsPct: 50,
      wantsPct: 20,
      savingsPct: 30,
    });
    expect(
      Number(
        (
          await db.box.findFirstOrThrow({
            where: { ...where, name: "New laptop" },
          })
        ).targetAmount,
      ),
    ).toBe(60000);
    expect(await db.boxEntry.count({ where })).toBe(0);
    await button("Chai").click();
    await expect(button("Save expense")).toBeDisabled();
    await dialog.getByLabel("Amount (INR)").fill("50.25");
    await expect(dialog.getByText(/left in Wants/)).toContainText("9,949.75");
    await checkWidth();
    await button("Back").click();
    expect(await db.expense.count({ where })).toBe(0);
    await button("Log your first expense").click();
    await button("Auto ride").click();
    await dialog.getByLabel("Amount (INR)").fill("75");
    await expect(dialog.getByText(/Balance after this purchase/)).toContainText(
      "9,925.25",
    );
    await button("Save expense").click();
    await expect(dialog.getByText(/Tracked balance/)).toContainText("9,925.25");
    await expect(button("Go to dashboard")).toBeVisible();
    await expect(button("Log your first expense")).toBeHidden();
    expect(await db.expense.findFirstOrThrow({ where })).toMatchObject({
      note: "Auto ride",
      bucket: "NEEDS",
    });
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "bills.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Date,Description,Debit,Credit\n2025-10-03,Internet,599,\n2025-11-03,Internet,599,\n2025-11-08,Bakery,40,",
      ),
    });
    await button("Import 3").click();
    await expect(dialog.getByText("Possible monthly bills")).toBeVisible();
    await expect(dialog.getByText("Day 3 of each month")).toBeVisible();
    await checkWidth();
    expect(await db.recurringRule.count({ where })).toBe(0);
    await page.reload();
    await dialog.getByLabel("Bucket for Internet").click();
    await page.getByRole("option", { name: "Needs" }).click();
    await button("Add monthly rule for Internet").click();
    await expect(dialog.getByText("Possible monthly bills")).toBeHidden();
    expect(await db.recurringRule.count({ where })).toBe(1);
    expect(await db.recurringRule.findFirstOrThrow({ where })).toMatchObject({
      frequency: "MONTHLY",
      note: "Internet",
      dayOfMonth: 3,
      bucket: "NEEDS",
    });
    await button("Go to dashboard").click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(page.getByText("Tracked Balance")).toBeVisible();
    await expect(page.getByLabel("₹9,925.25", { exact: true })).toBeVisible();
    expect(await db.income.count({ where })).toBe(0);

    // Exercise Telegram's /balance calculation against the same account and
    // real repositories. A later deposit changes both views exactly once.
    const telegramBalance = async () =>
      expectedBalance(
        {
          boxRepository: new PrismaBoxRepository(db),
          categoryRepository: new PrismaCategoryRepository(db),
          expenseRepository: new PrismaExpenseRepository(db),
          incomeRepository: new PrismaIncomeRepository(db),
        },
        await db.user.findUniqueOrThrow({ where: { id: user.id } }),
      );
    expect(await telegramBalance()).toMatchObject({
      anchor: 10000.25,
      income: 0,
      spent: 75,
      expected: 9925.25,
    });
    await db.income.create({
      data: { ...where, amount: 110.5, rawText: "Deposit", confidence: 1 },
    });
    await page.reload();
    await expect(page.getByLabel("₹10,035.75", { exact: true })).toBeVisible();
    expect(await telegramBalance()).toMatchObject({
      anchor: 10000.25,
      income: 110.5,
      spent: 75,
      expected: 10035.75,
    });
    await page.goto("/dashboard/account/data");
    // Let the account page finish its initial server action before removing the session.
    await expect(
      page.getByRole("button", { name: "Download transactions CSV" }),
    ).toBeEnabled();
    await expect(page.getByText("Last import completed")).toBeVisible();
    await expect(page.getByText("Possible monthly bills")).toBeHidden();
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

test("finishing the extras dialog still works when Telegram completed setup first", async ({
  page,
  context,
  baseURL,
}) => {
  const sessionToken = randomUUID();
  const user = await db.user.create({
    data: {
      email: `link-${sessionToken}@example.invalid`,
      sessions: {
        create: { sessionToken, expires: new Date(Date.now() + 3600000) },
      },
    },
  });
  try {
    await context.addCookies([
      {
        name: "authjs.session-token",
        value: sessionToken,
        url: baseURL!,
        httpOnly: true,
      },
    ]);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/dashboard");
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("button", { name: /don’t have a fixed income/ })
      .click();
    await expect(dialog.getByLabel("Monthly take-home income")).toHaveValue(
      "0",
    );
    await expect(
      dialog.getByText(/budget grows as you log earnings/),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Quick setup" }).click();
    await dialog.getByRole("button", { name: "Connect Telegram" }).click();
    await expect(
      dialog.getByRole("button", { name: "Open in Telegram" }),
    ).toBeEnabled();
    const { token } = await db.telegramLinkToken.findUniqueOrThrow({
      where: { userId: user.id },
    });
    const linked = await new PrismaUserRepository(db).linkTelegramByToken(
      token,
      sessionToken,
    );
    expect(linked?.hasOnboarded).toBe(true);
    expect(Number(linked?.monthlyIncome)).toBe(0);
    expect(await db.income.count({ where: { userId: user.id } })).toBe(0);
    await expect(dialog.getByText("Telegram connected")).toBeVisible({
      timeout: 10000,
    });
    await dialog.getByRole("button", { name: "Go to dashboard" }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(page.getByText("Income This Cycle").first()).toBeVisible();
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});
