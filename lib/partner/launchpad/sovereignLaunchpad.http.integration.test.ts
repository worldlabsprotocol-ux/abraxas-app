/**
 * Sovereign Launchpad HTTP route boundaries — PostgreSQL only (Build #744 Phase 2).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { Keypair } from "@solana/web3.js";
import nacl from "tweetnacl";
import { NextRequest } from "next/server";
import { encodeAccountSolanaSignInMessage } from "@/lib/auth/nativeAccount/solanaAuth/message";
import { generateTestSigningKeyPair } from "@/lib/decisionReceipts/signing";
import { resetAbraxasPgPoolForTests } from "@/lib/persistence/pgPool";
import { resetSovereignStagingPgPoolForTests } from "@/lib/persistence/boundary/sovereignStagingPg";
import { insertNativeAccount } from "@/lib/auth/nativeAccount/store";
import { enrollSandboxForAccount } from "@/lib/auth/nativeAccount/sandboxEnroll";
import { authenticatePartner } from "@/lib/partner/partnerAuth";
import {
  purgeSovereignLaunchpadPartnerData,
  sandboxPartnerIdForAccount,
} from "@/lib/partner/launchpad/sovereignIntegrationTestHelpers";

const integrationEnabled = process.env.ABRAXAS_SOVEREIGN_INTEGRATION_TEST === "1";
const sandboxEnabled = process.env.ABRAXAS_SOVEREIGN_SANDBOX_INTEGRATION === "1";
const databaseUrl = process.env.ABRAXAS_DATABASE_URL?.trim() ?? process.env.DATABASE_URL?.trim() ?? "";

const testEnv: Record<string, string> =
  integrationEnabled && sandboxEnabled && databaseUrl
    ? {
        ABRAXAS_SOVEREIGN_INTEGRATION_TEST: "1",
        ABRAXAS_SOVEREIGN_SANDBOX_INTEGRATION: "1",
        ABRAXAS_SOVEREIGN_NATIVE_ACCOUNT: "1",
        ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
        ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sovereign_ci_integration",
        ABRAXAS_PERSISTENCE_BACKEND: "postgres_direct",
        ABRAXAS_DATABASE_URL: databaseUrl,
        ABRAXAS_PG_SSL: "disable",
        ABRAXAS_NATIVE_ACCOUNT_MEMORY: "0",
        ABRAXAS_NATIVE_ACCOUNT_AUTH_ENABLED: "1",
        ABRAXAS_ACCOUNT_SESSION_SECRET: "ci-sovereign-integration-session-secret-32",
        ABRAXAS_BROWSER_SESSION_SECRET: "ci-sovereign-browser-session-secret-32",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
        NEXT_PUBLIC_SOLANA_NETWORK: "devnet",
        NODE_ENV: "test",
        VITEST: "true",
      }
    : {};

function partnerCookie(token: string): string {
  return `abraxas_partner_console_session=${token}`;
}

const accountOrigin = "http://localhost:3000";

function accountPost(path: string, body: object, cookie = "") {
  return new NextRequest(`${accountOrigin}${path}`, {
    method: "POST",
    headers: { origin: accountOrigin, cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe.runIf(integrationEnabled && sandboxEnabled && Boolean(databaseUrl))(
  "sovereign launchpad HTTP routes",
  () => {
    const otherAccountId = `abx_ac_${"d".repeat(32)}`;
    let admin: pg.Client;
    let applicationId = "";
    let consoleToken = "";
    let apiKeyRaw = "";

    beforeAll(async () => {
      Object.assign(process.env, testEnv);
      const signingKey = generateTestSigningKeyPair("sovereign-http-harness-test");
      process.env.ABRAXAS_SIGNING_KEY = JSON.stringify(signingKey.privateKeyJwk);
      process.env.ABRAXAS_PUBLIC_KEY = JSON.stringify(signingKey.publicKeyJwk);
      process.env.ABRAXAS_SIGNING_KEY_ID = signingKey.signingKeyId;
      resetAbraxasPgPoolForTests();
      resetSovereignStagingPgPoolForTests();
      admin = new pg.Client({ connectionString: databaseUrl });
      await admin.connect();
      await purgeSovereignLaunchpadPartnerData(
        admin,
        sandboxPartnerIdForAccount(otherAccountId),
        otherAccountId,
      );

    });

    afterAll(async () => {
      await admin?.end().catch(() => undefined);
      resetAbraxasPgPoolForTests();
      delete process.env.ABRAXAS_SIGNING_KEY;
      delete process.env.ABRAXAS_PUBLIC_KEY;
      delete process.env.ABRAXAS_SIGNING_KEY_ID;
    });

    it("exercises launchpad HTTP routes with real authorization", async () => {
      const { POST: challenge } = await import("@/app/api/auth/native/solana/challenge/route");
      const { POST: verify } = await import("@/app/api/auth/native/solana/verify/route");
      const { GET: getSession } = await import("@/app/api/auth/native/session/route");
      const { POST: enroll } = await import("@/app/api/sandbox/enroll/route");
      const wallet = Keypair.generate();
      const walletInput = { wallet_address: wallet.publicKey.toBase58(), solana_network: "devnet" };
      const challengePath = "/api/auth/native/solana/challenge";
      const verifyPath = "/api/auth/native/solana/verify";
      const enrollPath = "/api/sandbox/enroll";
      const challengeRes = await challenge(accountPost(challengePath, walletInput));
      expect(challengeRes.status).toBe(200);
      const { challenge: issued } = await challengeRes.json();
      const context = challengeRes.headers.get("set-cookie")?.split(";")[0] ?? "";
      const signature = Buffer.from(nacl.sign.detached(
        encodeAccountSolanaSignInMessage(issued.message), wallet.secretKey,
      )).toString("base64");
      const verifyInput = { ...walletInput, challenge_id: issued.challenge_id, signature };
      const verifyRes = await verify(accountPost(verifyPath, verifyInput, context));
      expect(verifyRes.status).toBe(200);
      const accountId = (await verifyRes.json()).account_id;
      const sessionCookie = verifyRes.cookies.get("abraxas_account_session");
      expect(sessionCookie?.value).toBeTruthy();
      const accountCookie = `abraxas_account_session=${sessionCookie?.value}`;
      expect((await verify(accountPost(verifyPath, verifyInput, context))).status).toBe(409);

      resetAbraxasPgPoolForTests();
      const sessionRes = await getSession(new NextRequest(`${accountOrigin}/api/auth/native/session`, {
        headers: { cookie: accountCookie },
      }));
      expect(await sessionRes.json()).toMatchObject({ authenticated: true, account_id: accountId });
      expect((await enroll(accountPost(enrollPath, {}))).status).toBe(401);
      const enrollRes = await enroll(accountPost(enrollPath, { application_name: "HTTP Route Integration App" }, accountCookie));
      expect(enrollRes.status).toBe(200);
      expect(enrollRes.headers.get("cache-control")).toBe("private, no-store");
      const enrollment = await enrollRes.json();
      applicationId = enrollment.application.application_id;
      consoleToken = enrollRes.cookies.get("abraxas_partner_console_session")?.value ?? "";
      apiKeyRaw = enrollment.api_key_shown_once;
      const enrollmentReplay = await enroll(accountPost(enrollPath, {}, accountCookie));
      expect(enrollmentReplay.status).toBe(200);
      expect(await enrollmentReplay.json()).toMatchObject({
        api_key_shown_once: null,
        application: { application_id: applicationId },
      });
      expect(consoleToken).toBeTruthy();
      expect(apiKeyRaw).toBeTruthy();

      const { GET: listApps } = await import("@/app/api/launchpad/applications/route");
      const listRes = await listApps(
        new NextRequest("http://localhost/api/launchpad/applications", {
          headers: { cookie: partnerCookie(consoleToken) },
        }),
      );
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      expect(listBody.ok).toBe(true);
      expect(listBody.workspace.partner_id).toBe(enrollment.partner_id);
      expect(listBody.workspace.applications).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: applicationId }),
      ]));

      const { GET: getApp, PATCH: patchApp } = await import(
        `@/app/api/launchpad/applications/[id]/route`
      );
      const getRes = await getApp(
        new NextRequest(`http://localhost/api/launchpad/applications/${applicationId}`, {
          headers: { cookie: partnerCookie(consoleToken) },
        }),
        { params: { id: applicationId } },
      );
      expect(getRes.status).toBe(200);
      const appRow = (await getRes.json()).application;
      expect(appRow.policy_id).toBeTruthy();
      expect(appRow.key_prefix).toBeTruthy();

      const patchRes = await patchApp(
        new NextRequest(`http://localhost/api/launchpad/applications/${applicationId}`, {
          method: "PATCH",
          headers: { cookie: partnerCookie(consoleToken), "content-type": "application/json" },
          body: JSON.stringify({ display_name: "Updated HTTP App" }),
        }),
        { params: { id: applicationId } },
      );
      expect(patchRes.status).toBe(200);

      const { POST: addReturnUrl } = await import(
        `@/app/api/launchpad/applications/[id]/return-urls/route`
      );
      const returnRes = await addReturnUrl(
        new NextRequest(`http://localhost/api/launchpad/applications/${applicationId}/return-urls`, {
          method: "POST",
          headers: { cookie: partnerCookie(consoleToken), "content-type": "application/json" },
          body: JSON.stringify({ return_url: "https://shop.example.com/abraxas/callback" }),
        }),
        { params: { id: applicationId } },
      );
      expect(returnRes.status).toBe(200);

      const { POST: runTest } = await import(`@/app/api/launchpad/applications/[id]/test/route`);
      const testRes = await runTest(
        new NextRequest(`http://localhost/api/launchpad/applications/${applicationId}/test`, {
          method: "POST",
          headers: { cookie: partnerCookie(consoleToken), "content-type": "application/json" },
          body: JSON.stringify({ scenario_id: "approved" }),
        }),
        { params: { id: applicationId } },
      );
      expect(testRes.status).toBe(200);
      const testBody = await testRes.json();
      expect(testBody.result.passed).toBe(true);
      const receiptId = testBody.result.callback_params.receipt_id;

      const { GET: validateReceipt } = await import(
        `@/app/api/launchpad/applications/[id]/receipts/validate/route`
      );
      const validate = () => validateReceipt(
        new NextRequest(
          `http://localhost/api/launchpad/applications/${applicationId}/receipts/validate?receipt_id=${encodeURIComponent(receiptId)}`,
          { headers: { cookie: partnerCookie(consoleToken) } },
        ),
        { params: { id: applicationId } },
      );
      resetAbraxasPgPoolForTests();
      const validateRes = await validate();
      expect(validateRes.status).toBe(200);
      const validateBody = await validateRes.json();
      expect(validateBody.signature_valid).toBe(true);
      expect(validateBody.harness_verification_ok).toBe(true);
      expect(validateBody.currently_valid).toBe(true);

      const { GET: exportPortable } = await import("@/app/api/receipts/[receiptId]/portable-verification/route");
      const portable = await exportPortable(
        new NextRequest(`http://localhost/api/receipts/${encodeURIComponent(receiptId)}/portable-verification`),
        { params: Promise.resolve({ receiptId }) },
      );
      expect(portable.status).toBe(503);
      expect(portable.headers.get("cache-control")).toBe("no-store");
      expect(await portable.json()).toEqual({ ok: false, error: "portable_receipt_store_unavailable" });

      await admin.query("update public.partner_launchpad_harness_receipts set expires_at = now() - interval '1 second' where receipt_id = $1", [receiptId]);
      expect(await (await validate()).json()).toMatchObject({
        signature_valid: true, currently_valid: false, validity: "expired", harness_verification_ok: false,
      });
      await admin.query("update public.partner_launchpad_harness_receipts set expires_at = $2, revoked_at = now() where receipt_id = $1",
        [receiptId, validateBody.expires_at]);
      expect(await (await validate()).json()).toMatchObject({
        signature_valid: true, currently_valid: false, validity: "access_revoked", harness_verification_ok: false,
      });

      const { GET: activity } = await import(
        `@/app/api/launchpad/applications/[id]/activity/route`
      );
      const activityRes = await activity(
        new NextRequest(`http://localhost/api/launchpad/applications/${applicationId}/activity`, {
          headers: { cookie: partnerCookie(consoleToken) },
        }),
        { params: { id: applicationId } },
      );
      expect(activityRes.status).toBe(200);
      expect((await activityRes.json()).events.length).toBeGreaterThan(0);

      const { GET: health } = await import(`@/app/api/launchpad/applications/[id]/health/route`);
      const healthRes = await health(
        new NextRequest(`http://localhost/api/launchpad/applications/${applicationId}/health`, {
          headers: { cookie: partnerCookie(consoleToken) },
        }),
        { params: { id: applicationId } },
      );
      expect(healthRes.status).toBe(200);

      await insertNativeAccount(otherAccountId);
      const otherEnrolled = await enrollSandboxForAccount({
        accountId: otherAccountId,
        applicationName: "Other tenant app",
      });
      expect(otherEnrolled.ok).toBe(true);
      if (!otherEnrolled.ok) return;
      const otherToken = otherEnrolled.operatorSessionToken ?? "";
      const crossTenantGet = await getApp(
        new NextRequest(`http://localhost/api/launchpad/applications/${applicationId}`, {
          headers: { cookie: partnerCookie(otherToken) },
        }),
        { params: { id: applicationId } },
      );
      expect(crossTenantGet.status).toBe(404);

      const replayRes = await runTest(
        new NextRequest(`http://localhost/api/launchpad/applications/${applicationId}/test`, {
          method: "POST",
          headers: { cookie: partnerCookie(consoleToken), "content-type": "application/json" },
          body: JSON.stringify({ scenario_id: "replay" }),
        }),
        { params: { id: applicationId } },
      );
      expect(replayRes.status).toBe(200);
      const replayBody = await replayRes.json();
      expect(replayBody.result.scenario_id).toBe("replay");

      const { POST: rotateCred } = await import(
        `@/app/api/launchpad/applications/[id]/credentials/rotate/route`
      );
      const rotateRes = await rotateCred(
        new NextRequest(
          `http://localhost/api/launchpad/applications/${applicationId}/credentials/rotate`,
          { method: "POST", headers: { cookie: partnerCookie(consoleToken) } },
        ),
        { params: { id: applicationId } },
      );
      expect(rotateRes.status).toBe(200);
      const newKey = (await rotateRes.json()).api_key as string;

      const revokedKeyAuth = await authenticatePartner(
        new NextRequest("http://localhost/api/v1/partner", {
          headers: { authorization: `Bearer ${apiKeyRaw}` },
        }),
      );
      expect(revokedKeyAuth?.ok).toBe(false);
      if (revokedKeyAuth && !revokedKeyAuth.ok) {
        expect(revokedKeyAuth.status).toBe(403);
      }

      const activeKeyAuth = await authenticatePartner(
        new NextRequest("http://localhost/api/v1/partner", {
          headers: { authorization: `Bearer ${newKey}` },
        }),
      );
      expect(activeKeyAuth?.ok).toBe(true);

      const { POST: revokeCred } = await import(
        `@/app/api/launchpad/applications/[id]/credentials/revoke/route`
      );
      const revokeRes = await revokeCred(
        new NextRequest(
          `http://localhost/api/launchpad/applications/${applicationId}/credentials/revoke`,
          { method: "POST", headers: { cookie: partnerCookie(consoleToken) } },
        ),
        { params: { id: applicationId } },
      );
      expect(revokeRes.status).toBe(200);

      const postRevokeAuth = await authenticatePartner(
        new NextRequest("http://localhost/api/v1/partner", {
          headers: { authorization: `Bearer ${newKey}` },
        }),
      );
      expect(postRevokeAuth?.ok).toBe(false);

      const { GET: verifyConfig } = await import("@/app/api/launchpad/public/verify-config/route");
      const slug = appRow.public_slug as string;
      const verifyConfigRes = await verifyConfig(
        new NextRequest(
          `http://localhost/api/launchpad/public/verify-config?app=${encodeURIComponent(slug)}&return_url=${encodeURIComponent("https://shop.example.com/abraxas/callback")}`,
        ),
      );
      expect(verifyConfigRes.status).toBe(200);
    }, 20_000);
  },
);

