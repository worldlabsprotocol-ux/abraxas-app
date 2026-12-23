// FILE: tests/native-auth/account-applications-operator-sign-in.spec.ts
import path from "node:path";
import { test, expect } from "@playwright/test";

const ARTIFACT_DIR = "/opt/cursor/artifacts/account-applications-sign-in-ux";

const VIEWPORTS = [
  { name: "1440-desktop", width: 1440, height: 900 },
  { name: "1024-narrow", width: 1024, height: 700 },
  { name: "390-mobile", width: 390, height: 844 },
] as const;

async function mockApplicationsOperatorState(page: import("@playwright/test").Page) {
  await page.route("**/api/auth/native/enabled", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        enabled: 1 === 1,
        operational: 1 === 1,
        auth_mode: "native",
        solana_operational: 1 === 1,
      }),
    }),
  );
  await page.route("**/api/auth/native/session", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ authenticated: false }) }),
  );
  await page.route("**/api/auth/wallet/session", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ authenticated: false }) }),
  );
  await page.route("**/api/launchpad/auth/session", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ authenticated: false }) }),
  );
  await page.route("**/api/account/overview", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        holder: { authenticated: false },
        wallet_auth: { authenticated: false },
        native_account: { authenticated: false, account_id: null, partner_membership_count: 0 },
        partner_console: { authenticated: false, partner_id: null, environment: null },
      }),
    }),
  );
}

test.describe("Account applications operator sign-in journey", () => {
  for (const vp of VIEWPORTS) {
    test(`opens guided account sign-in without page reload @ ${vp.name}`, async ({ page }) => {
      await mockApplicationsOperatorState(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/account/applications", { waitUntil: "networkidle" });

      const operatorCta = page.getByRole("button", { name: /Sign in to Abraxas account/i });
      await expect(operatorCta).toBeVisible();

      await operatorCta.click();

      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByRole("status")).toContainText(/durable Abraxas account/i);

      const cancel = page.getByRole("dialog").getByRole("button", { name: /^Cancel$/i });
      await expect(cancel).toBeVisible();
      const box = await cancel.boundingBox();
      expect(box).toBeTruthy();
      if (box) {
        expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 2);
      }

      await cancel.focus();
      await expect(cancel).toBeFocused();
      await cancel.click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `operator-recovery-${vp.name}.png`),
        fullPage: false,
      });
    });
  }

  test("hash entry opens dialog on load", async ({ page }) => {
    await mockApplicationsOperatorState(page);
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto("/account/applications#abraxas-native-account-sign-in", { waitUntil: "networkidle" });
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: /^Cancel$/i }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});