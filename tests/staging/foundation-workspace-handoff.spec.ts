import { expect, test } from "@playwright/test";

const receiptId = "fixture-receipt";

for (const width of [1440, 390]) {
  test(`saved receipt loads only after hydration at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 940 });
    const exportRequests: string[] = [];
    await page.route("**/api/receipts/*/portable-verification", async (route) => {
      exportRequests.push(new URL(route.request().url()).pathname);
      await route.fulfill({ json: { ok: true, bundle: { decision_receipt: { id: receiptId } } } });
    });
    await page.goto(`/verify?mode=receipt&receipt_id=${receiptId}`, { waitUntil: "domcontentloaded" });
    const load = page.getByRole("button", { name: "Load saved receipt" });
    await expect(load).toBeEnabled({ timeout: 60_000 });
    expect(exportRequests).toEqual([]);
    await load.click();
    await expect(page.locator("textarea")).toHaveValue(new RegExp(receiptId));
    expect(exportRequests).toEqual([`/api/receipts/${receiptId}/portable-verification`]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`saved-receipt-${width}.png`) });
  });

  test(`the saved receipt check stays in context after a verifier error at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 940 });
    const bundle = { decision_receipt: { id: receiptId } };
    await page.route("**/api/receipts/*/portable-verification", (route) =>
      route.fulfill({ json: { ok: true, bundle } }));
    await page.route("**/api/developers/verification-first/verify-bundle", (route) =>
      route.fulfill({ status: 503, json: { ok: false } }));
    const params = new URLSearchParams({ mode: "receipt", receipt_id: receiptId, app: "fixture-app", trust_challenge: "fixture-challenge" });
    await page.goto("/verify?" + params, { waitUntil: "domcontentloaded" });
    const [request] = await Promise.all([
      page.waitForRequest("**/api/developers/verification-first/verify-bundle"),
      page.getByRole("button", { name: "Check saved receipt" }).click(),
    ]);
    expect(request.postDataJSON()).toEqual({ bundle });
    await expect(page.getByText(/couldn’t check this receipt/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Valid", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Back to this application in Launchpad" })).toHaveAttribute(
      "href", "/developers/launchpad?app=fixture-app&view=test&trust_app=fixture-app&trust_challenge=fixture-challenge",
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test(`a non-exportable receipt never yields a verdict at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 940 });
    await page.route("**/api/receipts/*/portable-verification", (route) =>
      route.fulfill({ status: 404, json: { ok: false, error: "receipt_not_found" } }));
    await page.goto(`/verify?mode=receipt&receipt_id=${receiptId}`, { waitUntil: "domcontentloaded" });
    const load = page.getByRole("button", { name: "Load saved receipt" });
    await expect(load).toBeEnabled({ timeout: 60_000 });
    await load.click();
    await expect(page.getByText(/No portable decision receipt was found/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Valid", exact: true })).toHaveCount(0);
  });
}

test("Launchpad exits loading and retries after initialization fails", async ({ page }) => {
  let attempts = 0;
  let available = false;
  await page.route("**/api/launchpad/auth/session", async (route) => {
    attempts++;
    if (!available) await route.abort();
    else await route.fulfill({ json: { authenticated: false } });
  });
  await page.route("**/api/launchpad/policies", (route) => route.fulfill({ json: { policies: [] } }));
  await page.route("**/api/auth/native/session", (route) => route.fulfill({ json: { authenticated: false } }));
  await page.goto("/developers/launchpad?app=fixture-app", { waitUntil: "domcontentloaded" });
  const retry = page.getByRole("button", { name: "Retry workspace" });
  await expect(retry).toBeVisible({ timeout: 60_000 });
  const initialAttempts = attempts;
  available = true;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(page.getByText("Loading workspace…")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Continue your workspace" })).toBeVisible();
  expect(attempts).toBeGreaterThan(initialAttempts);
});
