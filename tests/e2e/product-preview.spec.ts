import { test, expect } from "@playwright/test";

test("the product tour follows the page theme and keeps preview changes local", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/#features");
  const tour = page.getByRole("region", { name: "Blipko product tour" });
  const image = tour.getByRole("tabpanel").locator("img");
  await expect(image).toHaveAttribute(
    "src",
    "/screenshots/dashboard-dark.webp",
  );

  await tour.getByRole("tab", { name: "Dashboard" }).press("ArrowRight");
  await expect(image).toHaveAttribute("src", "/screenshots/telegram-dark.webp");
  await tour.getByRole("button", { name: "Light preview" }).click();
  await expect(image).toHaveAttribute(
    "src",
    "/screenshots/telegram-light.webp",
  );
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  await page.setViewportSize({ width: 390, height: 844 });
  await tour.getByRole("tab", { name: "Boxes" }).click();
  await expect(image).toHaveAttribute("src", "/screenshots/boxes-light.webp");
  const expand = tour.getByRole("button", { name: "Enlarge Boxes screenshot" });
  await expand.click();
  const dialog = page.getByRole("dialog", { name: "Boxes" });
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  await expect(dialog.locator("img")).toHaveCSS("width", "2000px");
  await dialog.getByRole("button", { name: "Fit image" }).click();
  await page.keyboard.press("Escape");
  await expect(expand).toBeFocused();
});
