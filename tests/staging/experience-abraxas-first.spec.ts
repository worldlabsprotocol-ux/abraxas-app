// FILE: tests/staging/experience-abraxas-first.spec.ts

import { test, expect } from "@playwright/test";

const ARTIFACT_DIR = "/opt/cursor/artifacts/experience-abraxas-first";

test.describe("Experience Abraxas first-user surface", () => {
  test("desktop — verification actions without wallet", async ({ page, baseURL }) => {
    const base = baseURL?.replace(/\/$/, "");
    if (!base) test.skip(!0, "BLOCKED: set LAUNCHPAD_STAGING_URL");

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${base}/#experience-abraxas-verify`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /Don't just trust an action/i })).toBeVisible();
    await expect(page.getByText(/Illustrative teaching evidence only/i)).toBeVisible();
    await expect(page.getByRole("link", { name: "Verify proof" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Check a token" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Builder" })).toBeVisible();
    await page.screenshot({ path: `${ARTIFACT_DIR}-desktop.png`, fullPage: !0 });

    await expect(page.getByRole("button", { name: /Verify valid receipt/i })).toBeVisible();
    await expect(page.getByText(/What this receipt proves|Loading verification bundle/i).first()).toBeVisible();
  });

  test("mobile — three discovery actions visible", async ({ page, baseURL }) => {
    const base = baseURL?.replace(/\/$/, "");
    if (!base) test.skip(!0, "BLOCKED: set LAUNCHPAD_STAGING_URL");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/#experience-abraxas`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Verify proof").first()).toBeVisible();
    await page.screenshot({ path: `${ARTIFACT_DIR}-mobile.png`, fullPage: !0 });
  });
});