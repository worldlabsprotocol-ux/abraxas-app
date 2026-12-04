import { expect, test, devices } from "@playwright/test";
import { buildTokenEvidenceCommitment, exportPortableEvidence } from "../../lib/tokenTrustCheck/canonicalEvidence";

const mode = process.env.RUN_TOKEN_TRUST_BROWSER;
test.skip(mode !== "1" && mode !== "disabled", "Run against a local Token Trust Check fixture server");
test.use({ launchOptions: { chromiumSandbox: true } });

const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const commitment = buildTokenEvidenceCommitment([{
  dependency_type: "reusable_fact",
  source: "coingecko",
  token_mint: mint,
  network: "mainnet",
  coingecko_id: "usd-coin",
  observation_timestamp: "2026-12-04T00:00:00.000Z",
  price_usd: 1,
  market_cap_usd: 10,
  volume_24h_usd: 5,
  onchain: {
    address: mint, network: "mainnet", source: "solana_rpc", commitment: "finalized",
    slot: 123, program: "SPL Token", owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    decimals: 6, supply_base_units: "1234", mint_authority: null, freeze_authority: null, extensions: [],
  },
}]);
const evidence = exportPortableEvidence(commitment);

for (const [name, device] of [["desktop", devices["Desktop Chrome"]], ["mobile", devices["Pixel 7"]]] as const) {
  test.describe(name, () => {
    test.use({
      viewport: device.viewport,
      userAgent: device.userAgent,
      deviceScaleFactor: device.deviceScaleFactor,
      isMobile: device.isMobile,
      hasTouch: device.hasTouch,
    });
    test("hides the action and explains unavailability when disabled", async ({ page }, testInfo) => {
      test.skip(mode !== "disabled");
      await page.goto("/developers");
      await expect(page.getByRole("heading", { name: "Prove it works in sandbox" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Token Trust Check/ })).toHaveCount(0);
      await page.goto("/token-trust-check");
      await expect(page.getByText("Token assessments are unavailable in this environment.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Check Token" })).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath("token-check-disabled.png"), fullPage: true });
    });

    test("retries an assessment and downloads matching unsigned evidence (fixture)", async ({ page }, testInfo) => {
      test.skip(mode !== "1");
      await page.goto("/developers");
      const entry = page.getByRole("link", { name: /Token Trust Check/ });
      await expect(entry).toBeVisible();
      await entry.click();
      await expect(page).toHaveURL(/\/token-trust-check$/);
      let requests = 0;
      await page.route("**/api/token-trust-check/assess", (route) => {
        if (++requests === 1) return route.fulfill({ status: 502, json: { error: "Market evidence unavailable." } });
        return route.fulfill({ json: {
          success: true, mint,
          assessment: { decision: "sufficient_evidence", label: "Sufficient Evidence", summary: "Fixture assessment", findings: [], limitations: [], evidence_quality: "high", policy_version: "token-trust-policy-v1" },
          evidence: { digest: commitment.digest, entry_count: 1 },
          portable_evidence: evidence,
        } });
      });
      const input = page.getByLabel("Solana Mint Address");
      const check = page.getByRole("button", { name: "Check Token" });
      await expect(input).toBeVisible();
      await expect.poll(async () => {
        await input.fill(mint);
        return check.isEnabled();
      }).toBe(true);
      await check.click();
      await expect(page.getByText("Market evidence unavailable.")).toBeVisible();
      await page.getByRole("button", { name: "Retry last mint" }).click();
      await expect(page.getByRole("heading", { name: "Solana mint account" })).toBeVisible();
      await page.getByRole("button", { name: /Verify Evidence/ }).click();
      await expect(page.getByText("Unsigned evidence digest matches")).toBeVisible();
      await expect(page.getByText("Assessment Unsigned")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("unsigned-evidence.png"), fullPage: true });
      await page.getByRole("button", { name: "Show Portable Evidence" }).click();
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download Full Evidence JSON" }).click();
      expect((await download).suggestedFilename()).toBe("token-evidence-EPjFWdd5.json");
    });
  });
}
