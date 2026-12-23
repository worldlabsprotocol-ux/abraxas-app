// FILE: tests/native-auth/account-applications-operator-sign-in.spec.ts
// CI uses mocked APIs. Real Phantom/Brave: site-authorized wallet, duplicate connect, Review button, and signing need founder manual checklist (gate-b-account-signin-ux.md).
import path from "node:path";
import { test, expect } from "@playwright/test";

const ARTIFACT_DIR = "/opt/cursor/artifacts/account-applications-sign-in-ux-v2";
const STORE_ARTIFACT_DIR =
  "/cursor/stores/bc-0adf4f85-1361-4eb4-8932-09f770088fee/media/account-signin-ux-v2";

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
        native_account: {
          authenticated: false,
          account_id: null,
          partner_membership_count: 0,
          partner_memberships: [],
        },
        partner_console: { authenticated: false, partner_id: null, environment: null },
      }),
    }),
  );
}

function assertInViewport(
  box: { x: number; y: number; width: number; height: number } | null,
  viewport: { width: number; height: number },
) {
  expect(box).toBeTruthy();
  if (!box) return;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 2);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 2);
}

test.describe("Account applications operator sign-in journey", () => {
  for (const vp of VIEWPORTS) {
    test(`single native CTA + dialog actions in viewport @ ${vp.name}`, async ({ page }) => {
      await mockApplicationsOperatorState(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/account/applications", { waitUntil: "networkidle" });

      await expect(page.getByRole("button", { name: /^Sign in to Abraxas account$/i })).toHaveCount(1);
      await expect(page.getByRole("button", { name: /Continue with wallet sign-in/i })).toHaveCount(0);

      await page.getByRole("button", { name: /^Sign in to Abraxas account$/i }).click();
      const dialog = page.getByTestId("sol-account-signin-dialog");
      await expect(dialog).toBeVisible();

      const primary = dialog
        .getByRole("button", { name: /Connect with Phantom|^Phantom$/i })
        .or(dialog.getByRole("link", { name: /Install Phantom/i }))
        .first();
      const cancel = dialog.getByRole("button", { name: /^Cancel$/i });
      await expect(primary).toBeVisible();
      await expect(cancel).toBeVisible();

      assertInViewport(await primary.boundingBox(), vp);
      assertInViewport(await cancel.boundingBox(), vp);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `dialog-open-${vp.name}.png`),
        fullPage: false,
      });
      await page.screenshot({
        path: path.join(STORE_ARTIFACT_DIR, `dialog-open-${vp.name}.png`),
        fullPage: false,
      });

      await cancel.focus();
      await expect(cancel).toBeFocused();
      await cancel.press("Enter");
      await expect(dialog).toHaveCount(0);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `dialog-connect-${vp.name}.png`),
        fullPage: false,
      });
      await page.screenshot({
        path: path.join(STORE_ARTIFACT_DIR, `dialog-connect-${vp.name}.png`),
        fullPage: false,
      });
    });
  }

  test("hash entry opens single sign-in dialog", async ({ page }) => {
    await mockApplicationsOperatorState(page);
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto("/account/applications#abraxas-native-account-sign-in", { waitUntil: "networkidle" });
    await expect(page.getByTestId("sol-account-signin-dialog")).toBeVisible();
    await page.getByTestId("sol-account-signin-dialog").getByRole("button", { name: /^Cancel$/i }).click();
    await expect(page.getByTestId("sol-account-signin-dialog")).toHaveCount(0);
  });

  test("MOCKED — site-authorized Phantom shows Review after connect rejection", async ({ page }) => {
    await mockApplicationsOperatorState(page);
    await page.addInitScript(() => {
      const pubkey = {
        toBase58: () => "PlaywrightPhantom11111111111111111111111",
        toString: () => "PlaywrightPhantom11111111111111111111111",
      };
      (window as Window & {
        phantom?: { solana?: { isConnected: boolean; publicKey: typeof pubkey; connect: () => Promise<void> } };
      }).phantom = {
        solana: {
          isConnected: 1 === 1,
          publicKey: pubkey,
          connect: async () => {
            const err = new Error("Connection request rejected");
            (err as Error & { name: string }).name = "WalletConnectionError";
            throw err;
          },
        },
      };
    });
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto("/account/applications", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Sign in to Abraxas account$/i }).click();
    const dialog = page.getByTestId("sol-account-signin-dialog");
    await expect(dialog).toBeVisible();

    const phantomConnect = dialog
      .getByRole("button", { name: /Connect with Phantom|^Phantom$/i })
      .first();
    if (await phantomConnect.isVisible()) {
      await phantomConnect.click();
    }

    await expect(dialog.getByRole("button", { name: /Review sign-in request/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(dialog.getByText(/Connect your wallet/i)).toHaveCount(0);
  });

  test("operator section defers recovery until native sign-in", async ({ page }) => {
    await mockApplicationsOperatorState(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/account/applications", { waitUntil: "networkidle" });
    await expect(page.getByText(/unlock below/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Request authorized access/i })).toHaveCount(0);
  });
});