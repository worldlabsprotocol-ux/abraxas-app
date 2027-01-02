import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`the public product entry reaches setup and receipt checking at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Every important action deserves proof." })).toBeVisible();
    await expect(page.getByRole("link", { name: "Get started", exact: true })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Passport", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Check a token", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Get started", exact: true }).click();
    await expect(page.locator("#build-with-abraxas")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
    await page.getByRole("link", { name: "Check a proof", exact: true }).first().click();
    await page.getByRole("button", { name: "Open a receipt file" }).click();
    await expect(page.getByLabel("Receipt file", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Use demo receipt" })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
  });
}
