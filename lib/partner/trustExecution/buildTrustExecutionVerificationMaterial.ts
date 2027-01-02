// FILE: lib/partner/trustExecution/buildTrustExecutionVerificationMaterial.ts
// Portable artifacts for relying-party verification — no server currently_acceptable verdict.

import type { DecisionReceiptRecord } from "@/lib/decisionReceipts/types";
import { toIndependentVerifierRecord } from "@/lib/decisionReceipts/independentVerifierBridge";
import { publishSignedIssuerAuthorityFromRegistry } from "@/lib/persistence/boundary/issuerAuthority/buildFromRegistry";
import { resolveIssuerAuthorityRegistryContinuity } from "@/lib/persistence/boundary/issuerAuthority/registryContinuity";
import { evaluateSovereignCurrentValidity } from "@/lib/persistence/boundary/sovereignCurrentValidity/evaluate";
import { resolveReceiptKeyRuntimeEnvironment } from "@/lib/decisionReceipts/verificationKeyLifecycle/environment";
import { publishSignedReceiptStatusFromSovereignEvaluation } from "@/lib/persistence/boundary/trustDistribution/publishSignedReceiptStatus";
import type { TrustExecutionVerificationMaterial } from "./trustExecutionTypes";

export async function buildAuthoritativeVerificationMaterial(input: {
  record: DecisionReceiptRecord;
  applicationId: string;
  env: Record<string, string | undefined>;
  anchorPublicJwk: JsonWebKey;
  anchorPrivateJwk: JsonWebKey;
  anchorKeyId: string;
}): Promise<
  | { ok: true; material: TrustExecutionVerificationMaterial }
  | { ok: false; code: string }
> {
  const continuity = await resolveIssuerAuthorityRegistryContinuity({
    env: input.env,
    anchorKeyId: input.anchorKeyId,
  });
  if (!continuity.ok) return { ok: false, code: continuity.reason };

  const signedIssuer = publishSignedIssuerAuthorityFromRegistry({
    registryVersion: continuity.registryVersion,
    supersedesRegistryVersion: continuity.supersedesRegistryVersion,
    anchorKeyId: input.anchorKeyId,
    anchorPrivateJwk: input.anchorPrivateJwk,
    env: input.env,
  });
  if (!("payload" in signedIssuer)) {
    return { ok: false, code: signedIssuer.reason };
  }

  const evaluation = await evaluateSovereignCurrentValidity({
    record: input.record,
    signedIssuerAuthority: signedIssuer,
    trustAnchorPublicJwk: input.anchorPublicJwk,
    expectedApplicationId: input.applicationId,
    expectedPartnerId: input.record.partner_id,
    expectedPolicyId: input.record.policy_id,
    expectedEnvironment: resolveReceiptKeyRuntimeEnvironment(input.env),
    minimumRegistryVersion: continuity.registryVersion,
    acceptedRegistryVersion: continuity.registryVersion,
    expectedAuthorityStateDigest: continuity.authorityStateDigest,
    env: input.env,
  });

  if (!evaluation.store_available) {
    return { ok: false, code: "validity_store_unavailable" };
  }
  if (!evaluation.currently_acceptable || evaluation.lifecycle_status !== "active") {
    return {
      ok: false,
      code: evaluation.invalidation_reasons[0] ?? "authoritative_validity_not_acceptable",
    };
  }

  const signedStatus = await publishSignedReceiptStatusFromSovereignEvaluation({
    record: input.record,
    evaluation,
    signedIssuerAuthorityEnvironment: signedIssuer.payload.environment,
    env: input.env,
    sovereignOnly: true,
  });
  if (!("payload" in signedStatus)) {
    return { ok: false, code: signedStatus.reason };
  }

  return {
    ok: true,
    material: {
      portable_receipt: toIndependentVerifierRecord(input.record),
      signed_issuer_authority: signedIssuer,
      signed_status_statement: signedStatus,
    },
  };
}
