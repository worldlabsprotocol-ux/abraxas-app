import { expect, test } from "@playwright/test";

const pages: Array<[string, string | null]> = [
  ["/", null],
  ["/passport", "Customer workspace"],
  ["/account", "Customer workspace"],
  ["/account/applications", "Customer workspace"],
  ["/account/organizations", "Customer workspace"],
  ["/verify", "Customer workspace"],
  ["/token-trust-check", null],
];

for (const width of [390, 1440]) {
  for (const [path, nav] of pages) {
    test(`customer surface ${path} stays usable at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(page.locator("body")).toBeVisible();
      if (path === "/") {
        await expect(page.getByRole("heading", { name: "Every important action deserves proof." })).toBeVisible();
        await expect(page.getByRole("link", { name: "Get started", exact: true })).toHaveCount(1);
        await expect(page.getByRole("link", { name: "Open Passport" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Check a token" })).toBeVisible();
      }
      if (nav) {
        await expect(page.getByRole("navigation", { name: nav })).toBeVisible();
        await expect(page.getByRole("link", { name: "Passport" }).first()).toBeVisible();
        await expect(page.getByRole("link", { name: "Launchpad" }).first()).toBeVisible();
        await expect(page.getByRole("link", { name: "Check a proof" }).first()).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
    });
  }
}
