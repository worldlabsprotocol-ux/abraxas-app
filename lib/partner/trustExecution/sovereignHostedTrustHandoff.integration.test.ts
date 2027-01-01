/**
 * Sovereign hosted handoff + evaluate continuation (disposable PG, HTTP routes).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { Keypair } from "@solana/web3.js";
import { NextRequest } from "next/server";
import { authorityCheckpointFromStatement } from "@abraxas/independent-verifier";
import { applySovereignSliceSchema } from "@/lib/persistence/boundary/sovereignSlice/bootstrap";
import { resetSovereignStagingPgPoolForTests } from "@/lib/persistence/boundary/sovereignStagingPg";
import { signWalletScopedTrustMessage } from "@/lib/protocolExecution/walletSovereignTrustPath";
import { loadScopedTrustChallenge } from "@/lib/auth/walletAuthorization/scopedChallengePostgresStore";
import { generateTestSigningKeyPair } from "@/lib/decisionReceipts/signing";
import { registryEnv } from "@/lib/persistence/boundary/staging/build834Fixtures";
import { POST as authorizePOST } from "@/app/api/v1/partner-flow/trust-execution/authorize/route";
import { GET as continueContextGET } from "@/app/api/v1/hosted-handoff/continue-context/route";
import { POST as evaluatePOST } from "@/app/api/v1/partner-flow/evaluate/route";
import { createSovereignHostedTrustHandoff } from "./sovereignHostedTrustHandoff";
import {
  executePartnerTrustExecutionJourney,
  loadPartnerTrustExecutionJourney,
} from "./partnerTrustExecutionJourney";
import { authorizePartnerTrustExecution } from "./partnerTrustExecutionService";
import { verifyTrustExecutionMaterial, buildDemoTrustAnchorFromEnv } from "./verifyTrustExecutionMaterial";
import { listCommittedCustomerReceipts, loadCommittedTrustExecutionReceiptForExport } from "./loadTrustExecutionOutcomeReceipt";
import { verifyPortableBundle } from "@/lib/partner/portableIndependentVerification";
import { describeConfiguredIssuerAuthority } from "@/lib/persistence/boundary/issuerAuthority/registryContinuity";

const PROOF = process.env.ABRAXAS_SOVEREIGN_OPERATIONAL_PROOF === "1";
const describeProof = PROOF ? describe : describe.skip;

const PARTNER = "partner-handoff856";
const OTHER_PARTNER = "partner-handoff856-other";
const APP_A = "00000000-0000-4000-8000-000000008860";
const APP_B = "00000000-0000-4000-8000-000000008861";
const POLICY = "policy-handoff856";

vi.mock("@/lib/auth/ephemeralWallet/walletSession", () => ({
  requireEphemeralWalletScope: vi.fn(),
}));

vi.mock("@/lib/partner/launchpad/resolveLaunchpadApplication.server", () => ({
  getLaunchpadApplicationForPartner: vi.fn(async (applicationId: string, partnerId: string) => ({
    id: applicationId,
    partner_id: partnerId,
    environment: "sandbox",
    status: "active",
    policy_id: "policy-handoff856",
    policy_version: 1,
    updated_at: "2026-11-07T20:00:00.000Z",
  })),
  getLaunchpadApplicationById: vi.fn(async (applicationId: string) => ({
    id: applicationId,
    partner_id: "partner-handoff856",
    environment: "sandbox",
    status: "active",
    policy_id: "policy-handoff856",
    policy_version: 1,
    updated_at: "2026-11-07T20:00:00.000Z",
  })),
}));

describeProof("Sovereign hosted handoff and evaluate continuation", () => {
  let pool: pg.Pool;
  let kp: Keypair;
  let wallet: string;

  beforeAll(async () => {
    process.env.ABRAXAS_SOVEREIGN_ENV_CLASS = "disposable";
    process.env.ABRAXAS_SOVEREIGN_STAGING_FIXTURE_WRITES = "true";
    process.env.ABRAXAS_TRUST_EXECUTION_CONTROLLED_TEST_EVIDENCE = "1";
    process.env.ABRAXAS_TRUST_EXECUTION_FIXTURE_ATTESTATION = "disposable_ci_only";
    process.env.VERCEL_ENV = "development";

    const receiptKey = generateTestSigningKeyPair("handoff856-issuer");
    const anchorKey = generateTestSigningKeyPair("handoff856-anchor");
    const statusSignerKey = generateTestSigningKeyPair("handoff856-status");
    Object.assign(process.env, registryEnv(receiptKey, anchorKey, process.env), {
      ABRAXAS_STATUS_SIGNER_KEY_ID: statusSignerKey.signingKeyId,
      ABRAXAS_STATUS_SIGNER_PRIVATE_JWK: JSON.stringify(statusSignerKey.privateKeyJwk),
      ABRAXAS_STATUS_SIGNER_PUBLIC_JWK: JSON.stringify(statusSignerKey.publicKeyJwk),
      VERCEL_ENV: "development",
    });

    const dbName = "abraxas_handoff856_primary";
    const admin = new pg.Pool({
      connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/postgres",
    });
    if (!process.env.ABRAXAS_SOVEREIGN_STAGING_PG_URL?.trim()) {
      await admin.query(`drop database if exists "${dbName}"`);
      await admin.query(`create database "${dbName}"`);
    }
    await admin.end();
    const url =
      process.env.ABRAXAS_SOVEREIGN_STAGING_PG_URL?.trim()
      ?? `postgresql://postgres:postgres@127.0.0.1:5432/${dbName}`;
    process.env.ABRAXAS_SOVEREIGN_STAGING_PG_URL = url;
    process.env.ABRAXAS_DISPOSABLE_PG_TEST_URL = url;
    process.env.ABRAXAS_DATABASE_URL = url;
    pool = new pg.Pool({ connectionString: url });
    await applySovereignSliceSchema(pool);
    for (const pid of [PARTNER, OTHER_PARTNER]) {
      await pool.query(`insert into public.partners (partner_id, status) values ($1,'active') on conflict do nothing`, [pid]);
    }
    await pool.query(
      `update public.partners set status = 'pilot', allowed_environments = array['sandbox'] where partner_id = $1`,
      [PARTNER],
    );
    await pool.query(
      `insert into public.partner_policies (id, partner_id, version, name, rules_json, status)
       values ($1,$2,1,'handoff856','{}','active') on conflict (id, version) do nothing`,
      [POLICY, PARTNER],
    );
    await pool.query(
      `insert into public.issuer_signing_keys (signing_key_id, status) values ($1,'active') on conflict do nothing`,
      [receiptKey.signingKeyId],
    );
    for (const appId of [APP_A, APP_B]) {
      await pool.query(
        `insert into public.partner_launchpad_applications
           (id, partner_id, status, policy_id, policy_version, authority_source_revision)
         values ($1::uuid,$2,'active',$3,1,$4::timestamptz)
         on conflict (id) do update
           set partner_id = excluded.partner_id,
               authority_source_revision = excluded.authority_source_revision`,
        [appId, PARTNER, POLICY, "2026-11-07T20:00:00.000Z"],
      );
    }
    kp = Keypair.generate();
    wallet = kp.publicKey.toBase58();
    const walletSession = await import("@/lib/auth/ephemeralWallet/walletSession");
    vi.mocked(walletSession.requireEphemeralWalletScope).mockResolvedValue({
      ok: true,
      session: {
        sessionId: "sess_handoff856",
        walletAddress: wallet,
        solanaNetwork: "devnet",
        scopes: ["wallet:session"],
      },
    });
  }, 120_000);

  afterAll(async () => {
    resetSovereignStagingPgPoolForTests();
    await pool?.end().catch(() => undefined);
  });

  it("runs hosted handoff → continue-context → authorize+evaluate HTTP", async () => {
    const handoff = await createSovereignHostedTrustHandoff({
      partnerId: PARTNER,
      applicationId: APP_A,
      holderWalletAddress: wallet,
      origin: "https://ci.abraxas.test",
      solanaNetwork: "devnet",
    });
    expect(handoff.ok).toBe(true);
    if (!handoff.ok) return;

    const ctxReq = new NextRequest(
      `https://ci.abraxas.test/api/v1/hosted-handoff/continue-context?verify_request=${encodeURIComponent(handoff.handoff.verify_request)}`,
    );
    const ctxRes = await continueContextGET(ctxReq);
    expect(ctxRes.status).toBe(200);
    const ctxBody = await ctxRes.json();
    expect(ctxBody.sovereign_trust_execution).toBe(true);
    expect(ctxBody.application_id).toBe(APP_A);

    const row = await loadScopedTrustChallenge(handoff.handoff.challenge_id);
    const signature = signWalletScopedTrustMessage(row!.message, kp);
    const authorizeReq = new NextRequest("https://ci.abraxas.test/api/v1/partner-flow/trust-execution/authorize", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        challenge_id: handoff.handoff.challenge_id,
        signature,
        solana_network: "devnet",
      }),
    });
    const authorizeRes = await authorizePOST(authorizeReq);
    expect(authorizeRes.status).toBe(200);
    const authorizeBody = await authorizeRes.json();
    expect(authorizeBody.evaluation_continued).toBe(true);
    expect(authorizeBody.execution?.ok).toBe(true);
    expect(authorizeBody.execution?.receipt_id).toBeTruthy();

    const material = authorizeBody.execution.independent_verification_material;
    const anchor = buildDemoTrustAnchorFromEnv(process.env);
    expect(anchor).toBeTruthy();
    if (material && anchor) {
      const independent = verifyTrustExecutionMaterial({
        material,
        pinnedTrustAnchor: anchor,
        partnerId: PARTNER,
        policyId: POLICY,
      });
      expect(independent.cryptographically_authentic).toBe(true);
    }
    const receiptId = authorizeBody.execution.receipt_id as string;
    resetSovereignStagingPgPoolForTests();
    const receipt = await loadCommittedTrustExecutionReceiptForExport(receiptId);
    expect(receipt).toMatchObject({ applicationId: APP_A, record: { id: receiptId, partner_id: PARTNER, policy_id: POLICY } });
    const scope = { partnerId: PARTNER, applicationId: APP_A, cursor: null, limit: 1 };
    const history = await listCommittedCustomerReceipts(scope);
    expect(history.receipts).toEqual([expect.objectContaining({
      id: receiptId, decision: "approved", status: "recorded", environment: "sandbox",
    })]);
    expect(await listCommittedCustomerReceipts({
      ...scope, cursor: history.receipts[0].challenge_id,
    })).toEqual({ receipts: [], next_cursor: null });
    expect((await listCommittedCustomerReceipts({ ...scope, partnerId: OTHER_PARTNER })).receipts).toEqual([]);
    expect((await listCommittedCustomerReceipts({ ...scope, applicationId: APP_B })).receipts).toEqual([]);
    if (!receipt || !anchor || !material?.signed_issuer_authority) {
      throw new Error("Committed issuer receipt or fixture trust material unavailable");
    }
    const anchorKeyId = anchor.anchor_key_id;
    const issuer = describeConfiguredIssuerAuthority({ anchorKeyId });
    if (!issuer.ok) throw new Error(`Fixture issuer configuration failed: ${issuer.reason}`);
    const checkpoint = authorityCheckpointFromStatement(material.signed_issuer_authority);
    await pool.query(
      `insert into public.issuer_authority_registry_continuity
         (environment, registry_version, authority_state_digest, anchor_key_id)
       values ($1, $2, $3, $4)`,
      [issuer.environment, checkpoint.acceptedRegistryVersion, issuer.authorityStateDigest, anchorKeyId],
    );
    const { GET: exportPortable } = await import("@/app/api/receipts/[receiptId]/portable-verification/route");
    const exportSameReceipt = () => exportPortable(
      new NextRequest(`http://localhost/api/receipts/${encodeURIComponent(receiptId)}/portable-verification`),
      { params: Promise.resolve({ receiptId }) },
    );
    vi.stubEnv("ABRAXAS_PERSISTENCE_BACKEND", "postgres_direct");
    let portable;
    let revokedPortable;
    try {
      const exported = await exportSameReceipt();
      portable = await exported.json();
      if (!exported.ok) throw new Error(`Portable export failed: ${portable.error}`);
      await pool.query("update public.partners set allowed_environments = '{}' where partner_id = $1", [PARTNER]);
      const noSandboxAuthority = await exportSameReceipt();
      expect(noSandboxAuthority.status).toBe(503);
      expect(await noSandboxAuthority.json()).toMatchObject({ error: "authoritative_validity_indeterminate" });
      await pool.query("update public.partners set allowed_environments = array['sandbox'] where partner_id = $1", [PARTNER]);
      await pool.query("update public.decision_receipts set revoked_at = now(), status = 'revoked' where id = $1", [receiptId]);
      expect((await listCommittedCustomerReceipts(scope)).receipts).toEqual([
        expect.objectContaining({ id: receiptId, status: "revoked" }),
      ]);
      const revoked = await exportSameReceipt();
      revokedPortable = await revoked.json();
      if (!revoked.ok) throw new Error(`Revoked portable export failed: ${revokedPortable.error}`);
    } finally {
      vi.unstubAllEnvs();
      await pool.query("update public.partners set allowed_environments = array['sandbox'] where partner_id = $1", [PARTNER]);
      await pool.query("update public.decision_receipts set revoked_at = null, status = 'active' where id = $1", [receiptId]);
    }
    expect(portable.bundle.decision_receipt.id).toBe(receiptId);
    const verified = verifyPortableBundle({
      bundle: portable.bundle, integratorPinnedTrustAnchor: anchor, partnerId: PARTNER, policyId: POLICY,
      ...checkpoint,
    });
    expect(verified.failure_codes).toEqual([]);
    expect(verified).toMatchObject({
      cryptographically_authentic: true, issuer_currently_authorized: true,
      policy_and_audience_match: true, status_evidence_authentic: true, currently_acceptable: "yes",
    });
    expect(revokedPortable.bundle.decision_receipt.id).toBe(receiptId);
    expect(revokedPortable.bundle.signed_status_statement.payload.receipt_status).toBe("revoked");
    expect(verifyPortableBundle({
      bundle: revokedPortable.bundle, integratorPinnedTrustAnchor: anchor, partnerId: PARTNER, policyId: POLICY,
      ...checkpoint,
    })).toMatchObject({ cryptographically_authentic: true, currently_acceptable: "no" });
    expect(verifyPortableBundle({
      bundle: portable.bundle, integratorPinnedTrustAnchor: anchor, partnerId: OTHER_PARTNER, policyId: POLICY,
      ...checkpoint,
    }).policy_and_audience_match).toBe(false);
    const tamperedBundle = structuredClone(portable.bundle);
    tamperedBundle.decision_receipt.signature = "invalid-signature";
    expect(verifyPortableBundle({
      bundle: tamperedBundle, integratorPinnedTrustAnchor: anchor, partnerId: PARTNER, policyId: POLICY,
      ...checkpoint,
    }).cryptographically_authentic).toBe(false);
    expect(verifyPortableBundle({
      bundle: portable.bundle, integratorPinnedTrustAnchor: anchor, partnerId: PARTNER, policyId: POLICY,
      now: new Date(Date.parse(portable.bundle.decision_receipt.expires_at) + 1_000),
      ...checkpoint,
    }).currently_acceptable).not.toBe("yes");
    expect(await loadCommittedTrustExecutionReceiptForExport("not-an-issued-receipt")).toBeNull();

    const retry = await executePartnerTrustExecutionJourney({
      partnerId: PARTNER,
      applicationId: APP_A,
      challengeId: handoff.handoff.challenge_id,
    });
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    expect(retry.journey.receipt_id).toBe(authorizeBody.execution.receipt_id);
  });

  it("rejects cross-application journey access under same partner", async () => {
    const handoff = await createSovereignHostedTrustHandoff({
      partnerId: PARTNER,
      applicationId: APP_A,
      holderWalletAddress: wallet,
      origin: "https://ci.abraxas.test",
      solanaNetwork: "devnet",
    });
    expect(handoff.ok).toBe(true);
    if (!handoff.ok) return;
    const cross = await loadPartnerTrustExecutionJourney({
      partnerId: PARTNER,
      applicationId: APP_B,
      challengeId: handoff.handoff.challenge_id,
    });
    expect(cross.ok).toBe(false);
    if (cross.ok) return;
    expect(cross.code).toBe("application_mismatch");
  });

  it("rejects replay on authorize", async () => {
    const handoff = await createSovereignHostedTrustHandoff({
      partnerId: PARTNER,
      applicationId: APP_A,
      holderWalletAddress: wallet,
      origin: "https://ci.abraxas.test",
      solanaNetwork: "devnet",
    });
    expect(handoff.ok).toBe(true);
    if (!handoff.ok) return;
    const row = await loadScopedTrustChallenge(handoff.handoff.challenge_id);
    const signature = signWalletScopedTrustMessage(row!.message, kp);
    const first = await authorizePartnerTrustExecution({
      challengeId: handoff.handoff.challenge_id,
      walletAddress: wallet,
      signature,
      solanaNetwork: "devnet",
    });
    expect(first.ok).toBe(true);
    const second = await authorizePartnerTrustExecution({
      challengeId: handoff.handoff.challenge_id,
      walletAddress: wallet,
      signature,
      solanaNetwork: "devnet",
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.code).toBe("replay");
  });

  it("preserves legacy evaluate route export", () => {
    expect(typeof evaluatePOST).toBe("function");
  });
});
