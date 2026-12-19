import { test, expect } from "@playwright/test";

/**
 * One-shot Preview acceptance for PR #1023 — run with:
 * LAUNCHPAD_STAGING_URL=https://<preview>.vercel.app VERCEL_PROTECTION_BYPASS=… npx playwright test pr1023-preview-acceptance.spec.ts
 */
test.describe("PR 1023 Preview acceptance", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    if (!baseURL) test.skip(true, "set LAUNCHPAD_STAGING_URL");
    await page.goto(`${baseURL}/`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      sessionStorage.clear();
      localStorage.removeItem("abx_home_builder_discovery_v1");
    });
    await page.reload({ waitUntil: "domcontentloaded" });
  });

  test("desktop: intro visible, Start building focuses workspace", async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByTestId("public-token-check")).toBeVisible({ timeout: 20_000 });

    await page.locator("#start-sandbox").scrollIntoViewIfNeeded();
    await expect(page.getByRole("heading", { name: /Make every action verifiable/i })).toBeVisible();
    await expect(page.getByRole("list", { name: "Get started" })).toBeVisible();

    await page.screenshot({ path: "/opt/cursor/artifacts/pr1023-preview-desktop-builder-intro.png", fullPage: false });

    await page.locator('nav.rd-nav-root a[href="#start-sandbox"]').first().click();
    await expect(page).toHaveURL(/#start-sandbox/);

    await expect(page.getByRole("heading", { name: /Make every action verifiable/i })).toBeVisible();
    const task = page.locator("[data-homepage-active-task]").first();
    await expect(task).toBeVisible({ timeout: 15_000 });
    await expect(task).toBeInViewport();

    const introClipped = await page.evaluate(() => {
      const introEl = document.querySelector(".abx-home-builder-entry-intro");
      if (!introEl) return true;
      const rect = introEl.getBoundingClientRect();
      return rect.height < 40;
    });
    expect(introClipped).toBe(false);

    const taskTitle = await task.locator("h3, h2").first().textContent();
    expect(taskTitle?.toLowerCase()).toMatch(/connect|workspace|account|continue/i);

    await page.screenshot({ path: "/opt/cursor/artifacts/pr1023-preview-desktop-after-start-building.png", fullPage: false });
  });

  test("mobile: Start building shows intro and next action", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("public-token-check")).toBeVisible({ timeout: 20_000 });

    const startBuilding = page
      .locator(".rd-nav-mobile .rd-nav-primary-action, .rd-nav-mobile .rd-nav-start-building")
      .first();
    await expect(startBuilding).toBeVisible({ timeout: 30_000 });
    await startBuilding.click();
    await expect(page).toHaveURL(/#start-sandbox/);

    await expect(page.getByRole("heading", { name: /Make every action verifiable/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-homepage-active-task]").first()).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: "/opt/cursor/artifacts/pr1023-preview-mobile-after-start-building.png", fullPage: false });
  });
});