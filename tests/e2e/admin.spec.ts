import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
test.afterAll(async () => db.$disconnect());

test("admin access, controls, privacy and audit history", async ({
  page,
  context,
  baseURL,
}) => {
  test.skip(
    process.env.RUN_ADMIN_DB_TEST !== "1",
    "Requires a dedicated migrated test database",
  );
  test.setTimeout(120000);
  const url = new URL(process.env.DATABASE_URL!);
  expect(["localhost", "127.0.0.1"]).toContain(url.hostname);
  expect(url.pathname).toMatch(/^\/blipko_admin_/);
  expect(process.env.ADMIN_USER_ID).toBe("local-owner");
  expect(await db.adminSettings.count()).toBe(0);
  const owner = randomUUID(),
    token = randomUUID();
  const expires = new Date(Date.now() + 3600000);
  const signIn = async (value: string) =>
    context.addCookies([
      { name: "authjs.session-token", value, url: baseURL!, httpOnly: true },
    ]);
  const customer = await db.user.create({
    data: {
      email: token + "@example.invalid",
      name: "Test Customer",
      telegramId: "91000000000001",
      hasOnboarded: true,
      sessions: { create: { sessionToken: token, expires } },
      incomeCategories: { create: { name: "private-category" } },
      activity: { create: { day: new Date(), credits: 4, blocked: 1 } },
      providerCalls: {
        create: {
          model: "model-test",
          createdAt: new Date(),
          durationMs: 37,
          failed: false,
          estimatedUsd: 0.1234,
        },
      },
      logs: {
        create: {
          rawText: "private-spending-text",
          parsed: {},
          confidence: 0.5,
        },
      },
    },
  });
  const admin = await db.user.create({
    data: {
      id: "local-owner",
      name: "Restricted Owner",
      email: owner + "@example.invalid",
      sessions: { create: { sessionToken: owner, expires } },
    },
  });
  try {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Overview" })).toHaveCount(
      0,
    );
    await signIn(token);
    const forbidden = await page.goto("/admin/users/" + admin.id);
    expect(await forbidden!.text()).not.toContain("Restricted Owner");
    await expect(page.getByText("Support actions")).toHaveCount(0);
    await page.goto("/dashboard");
    await expect
      .poll(async () =>
        db.dailyActivity.count({
          where: { userId: customer.id, web: true },
        }),
      )
      .toBe(1);
    await signIn(owner);
    const session = await (
      await context.request.get("/api/auth/session")
    ).json();
    expect(session.user.id).toBe(admin.id);
    expect(session).not.toHaveProperty("sessionToken");
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByText("$0.1234")).toBeVisible();
    await page.getByRole("link", { name: "30d" }).click();
    await expect(page).toHaveURL(/days=30/);
    await page.setViewportSize({ width: 360, height: 760 });
    for (const route of ["usage", "health", "settings", "users"]) {
      await page.goto("/admin/" + route);
      await expect(page.locator("main h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (route === "usage")
        await expect(page.getByText("model-test")).toBeVisible();
    }
    await page.getByLabel("Search users").fill("Test Customer");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("link", { name: /Test Customer/ }).click();
    await expect(page.getByText("Support actions")).toBeVisible();
    const contents = await page.content();
    for (const value of [
      "private-category",
      "private-spending-text",
      customer.telegramId!,
    ])
      expect(contents).not.toContain(value);
    const confirm = async () => {
      await page.getByLabel("Reason for change").fill("Test support request");
      await page.getByRole("button", { name: "Confirm change" }).click();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
    };
    await page.getByRole("button", { name: "Set temporary limit" }).click();
    await page.getByLabel("Daily credits for the next 24 hours").fill("27");
    await confirm();
    await expect(page.getByText("4 / 27")).toBeVisible();
    await page.getByRole("button", { name: "Suspend account" }).click();
    await confirm();
    await expect(
      page.getByRole("button", { name: "Reactivate account" }),
    ).toBeVisible();
    expect(await db.session.count({ where: { userId: customer.id } })).toBe(0);
    await page.getByRole("button", { name: "Reactivate account" }).click();
    await confirm();
    await page.getByRole("button", { name: "Disconnect Telegram" }).click();
    await confirm();
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: customer.id } }))
        .telegramId,
    ).toBeNull();
    await page.goto("/admin/settings");
    await page.getByRole("button", { name: "Edit controls" }).click();
    await page.getByLabel("Daily AI credits per account").fill("8");
    await page.getByRole("switch", { name: "Voice transcription" }).click();
    await confirm();
    expect(
      await db.adminSettings.findUnique({ where: { id: 1 } }),
    ).toMatchObject({ dailyLimit: 8, voice: false, reminders: true });
    expect(await db.adminAudit.count({ where: { actorId: admin.id } })).toBe(5);
  } finally {
    await db.adminAudit.deleteMany({ where: { actorId: admin.id } });
    await db.adminSettings.deleteMany({ where: { id: 1 } });
    await db.user.deleteMany({
      where: { id: { in: [customer.id, admin.id] } },
    });
  }
});
