import { expect, test } from "@playwright/test";
import { verifyPortableBundle } from "../../lib/partner/portableIndependentVerification/verifyWithStandaloneVerifier";

for (const width of [1440, 390]) {
  test(`Launchpad retrieves and independently verifies the same Preview receipt at ${width}px`, async ({ page, context, baseURL }) => {
    const fixture = JSON.parse(process.env.PR1058_ACCEPTANCE_FIXTURE ?? "{}");
    const session = process.env.PR1058_LAUNCHPAD_SESSION;
    if (!baseURL || !session || !fixture.applicationId || !fixture.challengeId || !fixture.receiptId ||
        !fixture.partnerId || !fixture.policyId || !fixture.pinnedTrustAnchor ||
        !Number.isInteger(fixture.acceptedRegistryVersion) || !fixture.expectedAuthorityStateDigest) {
      throw new Error("Approved Preview receipt, Launchpad session, and independent trust pin are required");
    }
    await context.addCookies([{
      name: "abraxas_partner_console_session",
      value: session,
      url: baseURL,
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
    }]);
    await page.setViewportSize({ width, height: 900 });
    const params = new URLSearchParams({
      app: fixture.applicationId,
      view: "test",
      trust_app: fixture.applicationId,
      trust_challenge: fixture.challengeId,
    });
    await page.goto(`/developers/launchpad?${params}`);
    const exportPanel = page.getByTestId("builder-portable-export");
    const link = exportPanel.getByRole("link", { name: "Open hosted verify" });
    await expect(link).toBeVisible({ timeout: 30_000 });
    const href = await link.getAttribute("href");
    expect(new URL(href!, baseURL).searchParams.get("receipt_id") === fixture.receiptId).toBe(true);
    await link.click();
    const expectedPath = `/api/receipts/${encodeURIComponent(fixture.receiptId)}/portable-verification`;
    const [response] = await Promise.all([
      page.waitForResponse(candidate => new URL(candidate.url()).origin === new URL(baseURL).origin
        && new URL(candidate.url()).pathname === expectedPath && candidate.request().method() === "GET"),
      page.getByRole("button", { name: "Load saved receipt" }).click(),
    ]);
    expect(response.status()).toBe(200);
    const { bundle } = await response.json();
    expect(bundle?.decision_receipt?.id === fixture.receiptId).toBe(true);
    expect(bundle?.decision_receipt?.decision_context).toBe("sandbox_only");
    const verificationInput = {
      bundle,
      integratorPinnedTrustAnchor: fixture.pinnedTrustAnchor,
      partnerId: fixture.partnerId,
      policyId: fixture.policyId,
      acceptedRegistryVersion: fixture.acceptedRegistryVersion,
      expectedAuthorityStateDigest: fixture.expectedAuthorityStateDigest,
    };
    const verdict = verifyPortableBundle(verificationInput);
    expect(verdict).toMatchObject({
      cryptographically_authentic: true,
      issuer_currently_authorized: true,
      policy_and_audience_match: true,
      status_evidence_authentic: true,
      currently_acceptable: "yes",
    });
    expect(verifyPortableBundle({ ...verificationInput, partnerId: "unrelated-preview-tenant" }).currently_acceptable)
      .not.toBe("yes");
    expect(verifyPortableBundle({
      ...verificationInput,
      bundle: { ...bundle, decision_receipt: { ...bundle.decision_receipt, signature: "invalid" } },
    }).currently_acceptable).not.toBe("yes");
  });
}
