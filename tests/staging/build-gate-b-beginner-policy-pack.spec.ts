// FILE: tests/staging/build-gate-b-beginner-policy-pack.spec.ts
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const ARTIFACT_DIR = "/opt/cursor/artifacts/gate-b-beginner-policy-pack";

async function mockBeginnerStudioAuth(page: Page): Promise<void> {
  await page.route("**/api/auth/wallet/enabled", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      // pragma: allowlist secret
      body: JSON.stringify({ enabled: !0, operational: !0 }),
    });
  });
  await page.route("**/api/auth/wallet/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: !0,
        wallet_address: "GateBMockWalletAddress",
        session_id: "gate-b-preview-session",
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      }),
    });
  });
  await page.route("**/api/launchpad/auth/session", async (route) => {
    if (route.request().method() === "GET" || route.request().method() === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          // pragma: allowlist secret
          authenticated: !0,
          partner_id: "gate-b-partner",
          environment: "sandbox",
        }),
      });
      return;
    }
    await route.continue();
  });
  await page.route("**/api/launchpad/applications", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        workspace: { partner_id: "gate-b-partner", applications: [] },
      }),
    });
  });
}

test.describe("Gate B beginner policy pack before sandbox", () => {
  test.beforeAll(() => {
    mkdirSync(ARTIFACT_DIR, { recursive: !0 });
  });

  test("desktop — new integration requires pack then create", async ({ page, baseURL }) => {
    const base = baseURL ?? "http://127.0.0.1:3000";
    await mockBeginnerStudioAuth(page);
    await page.addInitScript(() => {
      sessionStorage.removeItem("abx_home_builder_discovery_v1");
      sessionStorage.removeItem("abraxas_integration_studio_draft_v1");
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${base}/developers/integration-studio`, { waitUntil: "domcontentloaded" });

    await expect(page.locator(".abx-studio-workspace--beginner")).toBeVisible({ timeout: 25_000 });
    await page.getByRole("button", { name: /Create a new integration/i }).click();
    await expect(page.getByTestId("beginner-policy-pack")).toBeVisible();
    await expect(page.getByTestId("beginner-create-test-app")).toHaveCount(0);

    await page.getByRole("button", { name: /Sandbox institutional protocol access/i }).click();
    await expect(page.getByTestId("beginner-create-test-app")).toBeVisible();
    await expect(page.getByTestId("beginner-selected-policy-pack")).toContainText(
      "Sandbox institutional protocol access",
    );

    let createBody: Record<string, unknown> | null = null;
    await page.route("**/api/developers/integration-studio", async (route) => {
      if (route.request().method() === "POST") {
        createBody = route.request().postDataJSON() as Record<string, unknown>;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: !0,
            application: {
              id: "app-gate-b",
              application_id: "app-gate-b",
              application_name: "Gate B test",
              policy_id: "sandbox_institutional_protocol_access",
              policy_template_id: "sandbox_institutional_protocol_access",
              public_slug: "gate-b-test",
              environment: "sandbox",
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.getByPlaceholder("My test app").fill("Gate B test");
    await page.getByRole("button", { name: /Create and run test/i }).click();
    await expect(page.getByText("Choose a policy pack on the Policy stage")).toHaveCount(0);
    expect(createBody).not.toBeNull();
    expect(createBody?.policy_template_id).toBe("sandbox_institutional_protocol_access");

    await page.screenshot({ path: `${ARTIFACT_DIR}/gate-b-beginner-desktop.png`, fullPage: !0 });
  });

  test("mobile — policy pack grid fits viewport", async ({ page, baseURL }) => {
    const base = baseURL ?? "http://127.0.0.1:3000";
    await mockBeginnerStudioAuth(page);
    await page.addInitScript(() => {
      sessionStorage.removeItem("abx_home_builder_discovery_v1");
      sessionStorage.removeItem("abraxas_integration_studio_draft_v1");
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/developers/integration-studio`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".abx-studio-workspace--beginner")).toBeVisible({ timeout: 25_000 });
    await page.getByRole("button", { name: /Create a new integration/i }).click();
    await expect(page.getByTestId("beginner-policy-pack-chooser")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    expect(overflow).toBe(!0);
    await page.screenshot({ path: `${ARTIFACT_DIR}/gate-b-beginner-mobile.png`, fullPage: !0 });
  });
});