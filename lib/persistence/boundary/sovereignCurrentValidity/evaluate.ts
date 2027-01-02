// FILE: lib/persistence/boundary/sovereignCurrentValidity/evaluate.ts
// Complete current-validity on sovereign path — issuer trust from signed statements, not DB alone.

import type { DecisionReceiptCanonicalPayload, DecisionReceiptRecord } from "@/lib/decisionReceipts/types";
import { buildCanonicalPayload } from "@/lib/decisionReceipts/canonical";
import { DECISION_RECEIPT_SCHEMA_V1_1 } from "@/lib/decisionReceipts/schema/v1_1_0.constants";
import { verifyReceiptSignature } from "@/lib/decisionReceipts/signing";
import { resolveReceiptStatus } from "@/lib/decisionReceipts/views";
import {
  isReceiptIssuanceAuthorizable,
  issuanceFinalizationInvalidationReasons,
} from "@/lib/decisionReceipts/issuanceFinalization";
import type { SignedIssuerAuthorityStatement } from "../issuerAuthority/contract";
import { resolveIssuerKeyFromSignedStatement } from "../issuerAuthority/resolveIssuerKey";
import { isReceiptSupersededOnSovereignPg } from "../verticalSlice/supersessionRead";
import { evaluateClaimEvidenceOnSovereignPg } from "../verticalSlice/claimEvidenceRead";
import { querySovereignStagingPg } from "../sovereignStagingPg.runtime";
import type { SovereignFreshnessEvaluation } from "../verticalSlice/freshnessEvaluation";
import { deriveCurrentValidityDecision } from "@/lib/decisionReceipts/currentValidity/unifiedContract";
import { evaluateApplicationScopeOnSovereignPg } from "../verticalSlice/applicationScopeRead";

export type SovereignCurrentValidityResult = SovereignFreshnessEvaluation & {
  cryptographically_valid: boolean;
  superseded: boolean;
  claims_current: boolean;
  evidence_current: boolean;
  lifecycle_status: "active" | "expired" | "revoked" | "superseded" | "invalidated";
};

type PartnerRow = { status: string; allowed_environments: string[] };
type PolicyRow = { status: string; deprecate_effective_at: string | null; partner_id: string };

export async function evaluateSovereignCurrentValidity(input: {
  record: DecisionReceiptRecord;
  signedIssuerAuthority: SignedIssuerAuthorityStatement;
  trustAnchorPublicJwk: JsonWebKey;
  minimumRegistryVersion?: number;
  acceptedRegistryVersion?: number;
  expectedAuthorityStateDigest?: string;
  expectedPartnerId?: string;
  expectedPolicyId?: string;
  expectedEnvironment?: "demo" | "production";
  /** When set, requires authoritative Launchpad binding on sovereign PG (fail closed). */
  expectedApplicationId?: string | null;
  now?: Date;
  env?: Record<string, string | undefined>;
}): Promise<SovereignCurrentValidityResult> {
  const env = input.env ?? process.env;
  const now = input.now ?? new Date();
  const reasons: string[] = [];
  let storeAvailable = true;

  const runtimeEnv = input.expectedEnvironment
    ?? (input.record.decision_context === "production" ? "production" : "demo");

  const sigKey = resolveIssuerKeyFromSignedStatement({
    statement: input.signedIssuerAuthority,
    trustAnchorPublicJwk: input.trustAnchorPublicJwk,
    keyId: input.record.signing_key_id,
    schemaVersion: input.record.schema_version,
    environment: runtimeEnv,
    mode: "signature_verification",
    now,
    minimumRegistryVersion: input.minimumRegistryVersion,
  });

  let cryptographicallyValid = false;
  if (input.record.schema_version === DECISION_RECEIPT_SCHEMA_V1_1) {
    const [
      { attachV11FieldsFromSidecar, buildSignedCanonicalV11 },
      { assertV11OperationalIntegrity },
    ] = await Promise.all([
      import("@/lib/decisionReceipts/v1_1_0/canonicalIssuance.server"),
      import("@/lib/decisionReceipts/v1_1_0/operationalIntegrity.server"),
    ]);
    const integrity = assertV11OperationalIntegrity(input.record);
    if (!integrity.ok) reasons.push(...integrity.reasons);
    const v11Record = attachV11FieldsFromSidecar(input.record);
    const { payload, payloadHash } = buildSignedCanonicalV11(v11Record);
    if (input.record.payload_hash !== payloadHash) reasons.push("payload_hash_mismatch");
    if (sigKey.ok) {
      cryptographicallyValid = input.record.payload_hash === payloadHash
        && verifyReceiptSignature(
          payload as DecisionReceiptCanonicalPayload,
          input.record.signature,
          sigKey.key.public_jwk,
        );
    } else {
      reasons.push(sigKey.reason);
    }
  } else {
    const payload = buildCanonicalPayload({
      receipt_id: input.record.id,
      decision_id: input.record.verification_decision_id,
      policy_id: input.record.policy_id,
      policy_version: input.record.policy_version,
      partner_id: input.record.partner_id,
      subject_pseudonym_id: input.record.subject_pseudonym_id,
      wallet_binding_ref: input.record.wallet_binding_ref,
      consent_receipt_id: input.record.consent_receipt_id,
      decision_result: input.record.decision_result,
      reason_codes: input.record.reason_codes,
      evaluated_claim_refs: input.record.evaluated_claim_refs,
      issuer_refs: input.record.issuer_refs,
      decision_context: input.record.decision_context,
      evaluated_at: input.record.evaluated_at,
      expires_at: input.record.expires_at,
    });
    if (sigKey.ok) {
      cryptographicallyValid = verifyReceiptSignature(
        payload,
        input.record.signature,
        sigKey.key.public_jwk,
      );
    } else {
      reasons.push(sigKey.reason);
    }
  }
  if (!cryptographicallyValid) reasons.push("signature_invalid");

  const authKey = resolveIssuerKeyFromSignedStatement({
    statement: input.signedIssuerAuthority,
    trustAnchorPublicJwk: input.trustAnchorPublicJwk,
    keyId: input.record.signing_key_id,
    schemaVersion: input.record.schema_version,
    environment: runtimeEnv,
    mode: "current_authorization",
    now,
    minimumRegistryVersion: input.minimumRegistryVersion,
    acceptedRegistryVersion: input.acceptedRegistryVersion,
    expectedAuthorityStateDigest: input.expectedAuthorityStateDigest,
  });
  const issuerAuthorized = authKey.ok;
  if (!authKey.ok) {
    reasons.push(authKey.reason);
    reasons.push("issuer_not_authorized");
  }

  const expectedPartner = input.expectedPartnerId ?? input.record.partner_id;
  const expectedPolicy = input.expectedPolicyId ?? input.record.policy_id;
  const policyAudienceMatch =
    input.record.partner_id === expectedPartner && input.record.policy_id === expectedPolicy;
  if (!policyAudienceMatch) reasons.push("policy_audience_mismatch");

  const storedStatus = resolveReceiptStatus(input.record);
  reasons.push(...issuanceFinalizationInvalidationReasons(input.record));
  if (storedStatus === "revoked") reasons.push("receipt_revoked");
  if (
    storedStatus === "expired"
    || (input.record.expires_at && new Date(input.record.expires_at).getTime() <= now.getTime())
  ) {
    reasons.push("receipt_expired");
  }

  let superseded = false;
  const supersession = await isReceiptSupersededOnSovereignPg(input.record.id, env);
  if ("store_unavailable" in supersession && supersession.store_unavailable) {
    storeAvailable = false;
    reasons.push("validity_store_unavailable");
  } else if (supersession.superseded) {
    superseded = true;
    reasons.push("receipt_superseded");
  }

  const partnerResult = await querySovereignStagingPg<PartnerRow>(
    `select status, allowed_environments from public.partners where partner_id = $1 limit 1`,
    [input.record.partner_id],
    env,
  );
  if ("error" in partnerResult) {
    storeAvailable = false;
    reasons.push("validity_store_unavailable");
  }
  const partner = "error" in partnerResult ? undefined : partnerResult.rows[0];
  const partnerOperational = partner?.status === "active" || (
    partner?.status === "pilot"
    && input.record.decision_context === "sandbox_only"
    && runtimeEnv === "demo"
    && partner.allowed_environments?.includes("sandbox")
  );
  if (!partnerOperational && storeAvailable) reasons.push("partner_inactive");

  const policyResult = await querySovereignStagingPg<PolicyRow>(
    `select status, deprecate_effective_at, partner_id from public.partner_policies
      where id = $1 and version = $2 limit 1`,
    [input.record.policy_id, input.record.policy_version],
    env,
  );
  if ("error" in policyResult) {
    storeAvailable = false;
    reasons.push("validity_store_unavailable");
  }
  let policyActive = false;
  if (!("error" in policyResult) && policyResult.rows[0]) {
    const row = policyResult.rows[0];
    policyActive =
      row.partner_id === input.record.partner_id
      && row.status === "active"
      && !(row.deprecate_effective_at && new Date(row.deprecate_effective_at).getTime() <= now.getTime());
  }
  if (!policyActive && storeAvailable) reasons.push("policy_no_longer_valid");

  const claimEvidence = await evaluateClaimEvidenceOnSovereignPg(input.record, env, now);
  if (!claimEvidence.store_available) {
    storeAvailable = false;
    reasons.push("validity_store_unavailable");
  } else {
    reasons.push(...claimEvidence.reasons);
  }

  const applicationScope = await evaluateApplicationScopeOnSovereignPg({
    receiptId: input.record.id,
    partnerId: input.record.partner_id,
    expectedApplicationId: input.expectedApplicationId,
    env,
  });
  if (!applicationScope.store_available) {
    storeAvailable = false;
    reasons.push("validity_store_unavailable");
  } else {
    reasons.push(...applicationScope.reasons);
  }

  const notExpired =
    storedStatus !== "expired"
    && !(input.record.expires_at && new Date(input.record.expires_at).getTime() <= now.getTime());

  const decision = deriveCurrentValidityDecision(
    {
      cryptographically_valid: cryptographicallyValid,
      issuer_authorized: issuerAuthorized,
      issued_approved: cryptographicallyValid && input.record.decision_result === "approved",
      policy_and_audience_match: policyAudienceMatch,
      partner_operational: partnerOperational,
      policy_active: policyActive,
      claims_current: claimEvidence.claims_current,
      evidence_current: claimEvidence.evidence_current,
      receipt_status_active: storedStatus === "active" && isReceiptIssuanceAuthorizable(input.record),
      not_expired: notExpired,
      not_superseded: !superseded,
      store_available: storeAvailable,
      application_scope_satisfied: applicationScope.application_scope_satisfied,
    },
    reasons,
  );

  return {
    signature_authentic: cryptographicallyValid,
    issuer_authorized: issuerAuthorized,
    policy_and_audience_match: policyAudienceMatch,
    currently_acceptable: decision.currently_acceptable,
    cryptographically_valid: cryptographicallyValid,
    superseded,
    lifecycle_status: decision.lifecycle_status,
    invalidation_reasons: Array.from(new Set(reasons)),
    store_available: storeAvailable,
    checked_at: now.toISOString(),
    claims_current: claimEvidence.claims_current,
    evidence_current: claimEvidence.evidence_current,
  };
}
