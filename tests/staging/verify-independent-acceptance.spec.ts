// FILE: tests/staging/verify-independent-acceptance.spec.ts
// BUILD #966 — default /verify independent flow acceptance (hosted demo).
// Updated for PR #1015: teaching hero, receipt checks, and teaching-outcome controls.

import { expect, test } from "@playwright/test";

const DEMO_SCENARIOS = [
  { id: "valid", label: "Valid example", verdict: "Valid" },
  { id: "wrong_audience", label: "Wrong audience", verdict: "Wrong audience" },
  { id: "revoked", label: "Revoked receipt", verdict: "Revoked" },
  { id: "stale_status", label: "Stale status", verdict: "Needs fresh status" },
  { id: "tampered_signature", label: "Altered signature", verdict: "Not valid" },
] as const;

test.describe("Independent verification default /verify", () => {
  test("entry keeps verification as the only primary actions", async ({ page }) => {
    await page.goto("/verify");
    await expect(page.getByRole("heading", { name: "Verify a receipt independently" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Use demo receipt" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Open a receipt file" })).toBeVisible();
    await expect(page.getByText("Next: verify offline", { exact: false })).toHaveCount(0);
  });

  test("valid demo shows verdict, receipt checks, and next action", async ({ page }) => {
    await page.goto("/verify");
    await page.getByText("Teaching example", { exact: true }).click();
    await page.getByRole("button", { name: "Use demo receipt" }).click();
    await expect(page.getByText("Hosted teaching receipt")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Valid", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Receipt checks" })).toBeVisible();
    await expect(page.getByText("What to do next", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try another receipt" })).toBeVisible();
    await page.getByText("Next: verify offline in your environment").click();
    await expect(page.getByText(/not on public npm/i)).toBeVisible();
    await expect(page.getByText(/build831:pack-verifier/)).toBeVisible();
  });

  for (const scenario of DEMO_SCENARIOS.filter((s) => s.id !== "valid")) {
    test(`teaching outcome: ${scenario.id}`, async ({ page }) => {
      await page.goto("/verify");
      await page.getByText("Teaching example", { exact: true }).click();
      await page.getByRole("button", { name: "Use demo receipt" }).click();
      await expect(page.getByRole("heading", { name: "Valid", exact: true })).toBeVisible({ timeout: 30_000 });
      await page.getByText("Try another teaching outcome").click();
      await page.getByRole("button", { name: scenario.label }).click();
      await expect(page.getByRole("heading", { name: scenario.verdict, exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByText("What to do next", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Receipt checks")).toBeVisible();
    });
  }

  test("malformed paste keeps input and offers recovery", async ({ page }) => {
    await page.goto("/verify");
    await page.getByRole("button", { name: "Open a receipt file" }).click();
    await expect(page.getByText(/Expected shape/i)).toBeHidden();
    const textarea = page.locator("textarea");
    const bad = "BUILD966_POST_MERGE=1";
    await textarea.fill(bad);
    await page.getByRole("button", { name: "Check this bundle" }).click();
    await expect(page.getByText(/doesn’t look like a receipt file/i)).toBeVisible();
    await expect(textarea).toHaveValue(bad);
    await page.getByText("Practice with a teaching receipt", { exact: true }).click();
    await page.getByRole("button", { name: "Use demo receipt instead" }).click();
    await expect(page.getByRole("heading", { name: "Valid", exact: true })).toBeVisible({ timeout: 30_000 });
  });

  test("load teaching sample then verify paste", async ({ page }) => {
    await page.goto("/verify");
    await page.getByRole("button", { name: "Open a receipt file" }).click();
    await page.getByText("Practice with a teaching receipt", { exact: true }).click();
    await page.getByRole("button", { name: "Load teaching sample" }).click();
    await expect(page.getByText(/Teaching sample loaded/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("textarea")).toContainText("abraxas_portable_verification_bundle");
    await page.getByRole("button", { name: "Check this bundle" }).click();
    await expect(page.getByRole("heading", { name: "Valid", exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Hosted teaching receipt")).toBeVisible();
  });

  test("Trade Edge signal stays in the browser and is not sent to the hosted verifier", async ({ page }) => {
    await page.goto("/verify");
    await page.getByRole("button", { name: "Open a receipt file" }).click();
    let hostedCalls = 0;
    await page.route("**/api/developers/verification-first/verify-bundle", (route) => {
      hostedCalls += 1;
      return route.abort();
    });
    await page.locator("textarea").fill(
      JSON.stringify({
        rule_version: "abraxas-trade-edge-v1",
        mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      }),
    );
    await page.getByRole("button", { name: "Check this bundle" }).click();
    await expect(page.getByText("Use Trade Edge for this signal")).toBeVisible();
    await expect(page.getByRole("link", { name: "Trade Edge" })).toHaveAttribute("href", "/trade-edge");
    expect(hostedCalls).toBe(0);
  });

  test("malformed paste recovery on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/verify");
    await page.getByRole("button", { name: "Open a receipt file" }).click();
    await page.locator("textarea").fill("{not-json");
    await page.getByRole("button", { name: "Check this bundle" }).click();
    await expect(page.getByText(/doesn’t look like a receipt file/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Load teaching sample" })).toBeHidden();
    await expect(page.locator("textarea")).toHaveValue("{not-json");
  });

  test("mobile layout keeps verdict and next action visible", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/verify");
    await page.getByText("Teaching example", { exact: true }).click();
    await page.getByRole("button", { name: "Use demo receipt" }).click();
    await expect(page.getByRole("heading", { name: "Valid", exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("What to do next", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Receipt checks" })).toBeVisible();
  });
});
