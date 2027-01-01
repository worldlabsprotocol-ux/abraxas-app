import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const outDir = join("preview-acceptance-results", "screenshots");
mkdirSync(outDir, { recursive: true });

const pages = [
  { path: "/", name: "homepage", check: async (page) => {
    await expect(page.getByRole("heading", { name: "Every important action deserves proof." })).toBeVisible();
    await expect(page.getByRole("link", { name: "Get started", exact: true })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Passport" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Check a token" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tools in the same product" })).toBeVisible();
    // Nav mark is ~32px; homepage product intro mark is emblemSize={96}.
    // Measure the hero header mark (and confirm the largest page mark) so the
    // assertion cannot latch onto the sticky nav emblem.
    const heroLogo = page
      .locator("header")
      .filter({ has: page.getByRole("heading", { name: "Every important action deserves proof." }) })
      .locator(".abx-brand-living-sphere-mark")
      .first();
    await expect(heroLogo).toBeVisible();
    await expect(heroLogo.locator("img").first()).toBeVisible();
    await heroLogo.scrollIntoViewIfNeeded();
    await expect.poll(async () => {
      return heroLogo.evaluate((el) => {
        const rect = (el as HTMLElement).getBoundingClientRect();
        return Math.min(rect.width, rect.height);
      });
    }).toBeGreaterThanOrEqual(72);
    const largestMark = await page.evaluate(() => {
      const marks = Array.from(document.querySelectorAll(".abx-brand-living-sphere-mark"));
      return marks.reduce((max, el) => {
        const rect = (el as HTMLElement).getBoundingClientRect();
        return Math.max(max, rect.width, rect.height);
      }, 0);
    });
    expect(largestMark).toBeGreaterThanOrEqual(72);
  } },
  { path: "/passport", name: "passport", check: async (page) => {
    await expect(page.getByRole("navigation", { name: "Customer workspace" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Passport" }).first()).toBeVisible();
  } },
  { path: "/account", name: "account", check: async (page) => {
    await expect(page.getByRole("navigation", { name: "Customer workspace" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Account" }).first()).toBeVisible();
  } },
  { path: "/account/applications", name: "applications", check: async (page) => {
    await expect(page.getByRole("navigation", { name: "Customer workspace" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
  } },
  { path: "/account/organizations", name: "organizations", check: async (page) => {
    await expect(page.getByRole("navigation", { name: "Customer workspace" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Organizations" })).toBeVisible();
  } },
  { path: "/verify", name: "verify", check: async (page) => {
    await expect(page.getByRole("navigation", { name: "Customer workspace" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Check a proof" }).first()).toBeVisible();
  } },
  { path: "/token-trust-check", name: "token-check", check: async (page) => {
    await expect(page.locator("body")).toBeVisible();
  } },
  { path: "/developers/launchpad", name: "launchpad", check: async (page) => {
    await expect(page.getByRole("navigation", { name: "Customer workspace" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Launchpad" }).first()).toBeVisible();
  } },
] as const;

for (const width of [390, 1440]) {
  for (const entry of pages) {
    test(`screenshot ${entry.name} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(entry.path, { waitUntil: "domcontentloaded" });
      await entry.check(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 2);
      await page.screenshot({
        path: join(outDir, `${entry.name}-${width}.png`),
        fullPage: true,
      });
    });
  }
}
