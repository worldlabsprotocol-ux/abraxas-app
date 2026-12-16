// FILE: lib/partner/trustExecution/partnerTrustExecutionService.ts

import { randomBytes, randomUUID } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import {
  buildWalletScopedTrustExecutionMessage,
  normalizeAgentPrincipal,
  parseWalletScopedTrustExecutionBinding,
  scopedTrustBindingMatchesChallengeRow,
} from "@/lib/auth/walletAuthorization/scopedExecutionEnvelope";
import { verifyPassportSolanaPersonalMessage } from "@/lib/auth/passportSolanaAuth/verifySignature";
import { ScopedChallengeStoreUnavailableError } from "@/lib/auth/walletAuthorization/errors";
import {
  consumeScopedTrustChallengeAtomic,
  insertScopedTrustChallenge,
  loadScopedTrustChallenge,
} from "@/lib/auth/walletAuthorization/scopedChallengePostgresStore";
import { querySovereignStagingPg } from "@/lib/persistence/boundary/sovereignStagingPg";
import {
  PARTNER_TRUST_EXECUTION_ACTION,
  PARTNER_TRUST_EXECUTION_AUDIENCE,
  PARTNER_TRUST_EXECUTION_CHALLENGE_TTL_MS,
  PARTNER_TRUST_EXECUTION_RESOURCE_PREFIX,
} from "./constants";
import { bindTrustExecutionSubjectPseudonym } from "./trustExecutionSubjectBinding";

export type PartnerApplicationScope = {
  applicationId: string;
  partnerId: string;
  policyId: string;
  policyVersion: number;
  status: string;
  sourceRevision: string | null;
};

export async function loadPartnerApplicationAuthority(input: {
  partnerId: string;
  applicationId: string;
}): Promise<PartnerApplicationScope | null> {
  const result = await querySovereignStagingPg<{
    id: string;
    partner_id: string;
    policy_id: string;
    policy_version: number;
    status: string;
    authority_source_revision: string | null;
  }>(
    `select id, partner_id, policy_id, policy_version, status,
            authority_source_revision::text as authority_source_revision
     from public.partner_launchpad_applications
     where id = $1::uuid and partner_id = $2
     limit 1`,
    [input.applicationId, input.partnerId],
  );
  if ("error" in result) throw new ScopedChallengeStoreUnavailableError(result.error);
  const row = result.rows[0];
  if (!row) return null;
  return {
    applicationId: row.id,
    partnerId: row.partner_id,
    policyId: row.policy_id,
    policyVersion: row.policy_version,
    status: row.status,
    sourceRevision: row.authority_source_revision,
  };
}

export async function resolvePartnerApplicationScope(input: {
  partnerId: string;
  applicationId: string;
}): Promise<PartnerApplicationScope | null> {
  const scope = await loadPartnerApplicationAuthority(input);
  if (!scope || scope.status !== "active") return null;
  return scope;
}

export async function issuePartnerTrustExecutionChallenge(input: {
  partnerId: string;
  applicationId: string;
  holderWalletAddress: string;
  origin: string;
  uri: string;
  solanaNetwork: string;
  correlationId?: string;
  agentPrincipal?: string | null;
}): Promise<
  | {
      ok: true;
      challenge_id: string;
      correlation_id: string;
      expires_at: string;
      action: typeof PARTNER_TRUST_EXECUTION_ACTION;
      policy_id: string;
      policy_version: number;
      agent_principal: string | null;
    }
  | { ok: false; code: string }
> {
  const scope = await resolvePartnerApplicationScope({
    partnerId: input.partnerId,
    applicationId: input.applicationId,
  });
  if (!scope) return { ok: false, code: "application_scope_invalid" };

  let wallet: string;
  try {
    wallet = new PublicKey(input.holderWalletAddress.trim()).toBase58();
  } catch {
    return { ok: false, code: "invalid_wallet" };
  }

  const now = new Date();
  const issuedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + PARTNER_TRUST_EXECUTION_CHALLENGE_TTL_MS).toISOString();
  const challengeId = `wstc_${randomBytes(16).toString("hex")}`;
  const correlationId = input.correlationId?.trim() || randomUUID();
  const originNormalized = new URL(input.origin).origin;
  const domain = new URL(input.origin).host;
  const agentPrincipal = normalizeAgentPrincipal(input.agentPrincipal);
  if (input.agentPrincipal != null && String(input.agentPrincipal).trim() && !agentPrincipal) {
    return { ok: false, code: "invalid_agent_principal" };
  }

  const binding = {
    domain,
    audience: PARTNER_TRUST_EXECUTION_AUDIENCE,
    walletAddress: wallet,
    uri: input.uri,
    solanaNetwork: input.solanaNetwork,
    nonce: randomBytes(16).toString("hex"),
    issuedAt,
    expiresAt,
    requestId: challengeId,
    origin: originNormalized,
    partnerId: scope.partnerId,
    applicationId: scope.applicationId,
    action: PARTNER_TRUST_EXECUTION_ACTION,
    resource: `${PARTNER_TRUST_EXECUTION_RESOURCE_PREFIX}:${scope.applicationId}`,
    policyId: scope.policyId,
    agentPrincipal,
    human: {
      actionTitle: "Authorize trust execution",
      policyId: scope.policyId,
      authorizationSummary: `Authorize ${PARTNER_TRUST_EXECUTION_ACTION} for this partner application.`,
      environment: "Partner flow",
    },
  };

  const message = buildWalletScopedTrustExecutionMessage(binding);
  const subjectPseudonymId = bindTrustExecutionSubjectPseudonym({
    partnerId: scope.partnerId,
    applicationId: scope.applicationId,
    walletAddress: wallet,
  });
  await insertScopedTrustChallenge({
    binding,
    message,
    policyVersion: scope.policyVersion,
    correlationId,
    subjectPseudonymId,
  });

  return {
    ok: true,
    challenge_id: challengeId,
    correlation_id: correlationId,
    expires_at: expiresAt,
    action: PARTNER_TRUST_EXECUTION_ACTION,
    policy_id: scope.policyId,
    policy_version: scope.policyVersion,
    agent_principal: agentPrincipal,
  };
}

export async function getHolderTrustExecutionChallenge(challengeId: string): Promise<
  | {
      ok: true;
      challenge_id: string;
      message: string;
      expires_at: string;
      partner_id: string;
      application_id: string;
      policy_id: string;
      action: string;
      agent_principal: string | null;
      status: "pending" | "consumed" | "expired";
    }
  | { ok: false; code: string }
> {
  const row = await loadScopedTrustChallenge(challengeId);
  if (!row) return { ok: false, code: "not_found" };
  let status: "pending" | "consumed" | "expired" = "pending";
  if (row.consumedAt) status = "consumed";
  else if (new Date(row.expiresAt) <= new Date()) status = "expired";

  const parsedAgent = parseWalletScopedTrustExecutionBinding(row.message)?.agentPrincipal ?? null;

  return {
    ok: true,
    challenge_id: row.challengeId,
    message: row.message,
    expires_at: row.expiresAt,
    partner_id: row.partnerId,
    application_id: row.applicationId ?? "",
    policy_id: row.policyId,
    action: row.action,
    agent_principal: parsedAgent,
    status,
  };
}

export async function authorizePartnerTrustExecution(input: {
  challengeId: string;
  walletAddress: string;
  signature: string;
  solanaNetwork: string;
}): Promise<
  | { ok: true; authorization_ref: string; correlation_id: string }
  | { ok: false; code: string }
> {
  const row = await loadScopedTrustChallenge(input.challengeId);
  if (!row) return { ok: false, code: "not_found" };
  if (row.consumedAt) return { ok: false, code: "replay" };
  if (new Date(row.expiresAt) <= new Date()) return { ok: false, code: "expired" };

  let wallet: string;
  try {
    wallet = new PublicKey(input.walletAddress.trim()).toBase58();
  } catch {
    return { ok: false, code: "invalid_wallet" };
  }
  if (wallet !== row.walletAddress) return { ok: false, code: "wrong_wallet" };

  const valid = verifyPassportSolanaPersonalMessage({
    message: row.message,
    signature: input.signature,
    walletAddress: wallet,
  });
  if (!valid) return { ok: false, code: "invalid_signature" };

  const parsedBinding = parseWalletScopedTrustExecutionBinding(row.message);
  if (
    !parsedBinding
    || !scopedTrustBindingMatchesChallengeRow(parsedBinding, {
      partnerId: row.partnerId,
      applicationId: row.applicationId,
      action: row.action,
      policyId: row.policyId,
      walletAddress: row.walletAddress,
      nonce: row.nonce,
    })
  ) {
    return { ok: false, code: "invalid_binding" };
  }

  const consumed = await consumeScopedTrustChallengeAtomic({
    challengeId: input.challengeId,
    message: row.message,
    walletAddress: wallet,
    partnerId: row.partnerId,
    applicationId: row.applicationId ?? "",
    action: row.action,
  });
  if (!consumed.ok) return { ok: false, code: consumed.reason };

  return {
    ok: true,
    authorization_ref: consumed.authorizationRef,
    correlation_id: row.correlationId,
  };
}
