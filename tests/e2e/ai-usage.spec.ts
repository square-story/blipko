import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

test.afterAll(async () => db.$disconnect());

test("daily credits and reported tokens follow the signed-in account and UTC day", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(90000);
  // Standalone browser runs don't start the Telegram service. Never
  // overwrite a policy already published by a running bot.
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(process.env.DATABASE_URL!).hostname,
  );
  const { count } = local
    ? await db.aiUsagePolicy.createMany({
        data: [{ id: 1, dailyLimit: 7 }],
        skipDuplicates: true,
      })
    : { count: 0 };
  const { dailyLimit } = await db.aiUsagePolicy.findUniqueOrThrow({
    where: { id: 1 },
  });
  const sessionToken = randomUUID();
  const account = await db.user.create({
    data: {
      email: `usage-${sessionToken}@example.invalid`,
      hasOnboarded: true,
      timezone: "Asia/Kolkata",
      sessions: {
        create: { sessionToken, expires: new Date(Date.now() + 3600000) },
      },
      aiUsage: {
        create: {
          day: new Date("2020-01-01"),
          updateKeys: ["expired"],
          inputTokens: 999,
        },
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
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto("/dashboard");
    const card = page.getByRole("region", { name: "AI usage" });
    if (dailyLimit === 0) {
      await expect(card.getByText(/AI messages are disabled/)).toBeVisible();
      return;
    }
    await expect(
      card.getByText(`0 of ${dailyLimit.toLocaleString("en-IN")} used today`),
    ).toBeVisible();
    await expect(card.locator("time")).toContainText("5:30");
    await expect(card.locator("time")).toHaveAttribute(
      "datetime",
      /T00:00:00.000Z$/,
    );
    const where = { userId: account.id };
    const updateKeys = Array.from(
      { length: dailyLimit },
      (_, i) => `private-update-${i}`,
    );
    await db.aiDailyUsage.update({
      where,
      data: {
        day: new Date(),
        updateKeys: updateKeys.slice(1),
        inputTokens: 1200,
        outputTokens: 80,
      },
    });
    await card.getByRole("button", { name: "Refresh AI usage" }).click();
    await expect(
      card.getByText("1 credit left", { exact: true }),
    ).toBeVisible();
    await card.getByRole("link", { name: "View usage details" }).click();
    await expect(
      page
        .getByRole("navigation", { name: "Settings sections" })
        .getByRole("link", { name: "Usage", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    for (const n of ["1,200", "80", "1,280"])
      await expect(card.getByText(n, { exact: true })).toBeVisible();
    expect(await page.content()).not.toContain("private-update-");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await db.aiDailyUsage.update({ where, data: { updateKeys } });
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await expect(
      card.getByText("0 credits left", { exact: true }),
    ).toBeVisible();
    await expect(card.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
    await expect(card.getByText(/Daily limit reached/)).toBeVisible();
  } finally {
    await db.user.delete({ where: { id: account.id } });
    if (count)
      await db.aiUsagePolicy.deleteMany({ where: { id: 1, dailyLimit: 7 } });
  }
});
