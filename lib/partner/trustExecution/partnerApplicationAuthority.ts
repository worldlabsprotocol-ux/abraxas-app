// FILE: lib/partner/trustExecution/partnerApplicationAuthority.ts
// Authoritative partner application scope — one configured source per deployment.

import "server-only";

import { getLaunchpadApplicationForPartner } from "@/lib/partner/launchpad/resolveLaunchpadApplication.server";
import type { LaunchpadApplicationRow } from "@/lib/partner/launchpad/types";
import { querySovereignStagingPg } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { ScopedChallengeStoreUnavailableError } from "@/lib/auth/walletAuthorization/errors";
import {
  launchpadIsAuthoritativeApplicationScope,
  resolveTrustExecutionAuthorityMode,
} from "./trustExecutionAuthorityMode";
import type { PartnerApplicationScope } from "./trustExecutionTypes";

function revisionFromLaunchpadUpdatedAt(updatedAt: string | undefined): string | null {
  if (!updatedAt?.trim()) return null;
  const ms = Date.parse(String(updatedAt));
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function partnerScopeFromLaunchpadApplication(
  app: LaunchpadApplicationRow | null,
): PartnerApplicationScope | null {
  if (!app || app.environment !== "sandbox") return null;
  if (!app.id?.trim() || !app.partner_id?.trim() || !app.policy_id?.trim()) return null;
  if (!Number.isInteger(app.policy_version) || app.policy_version < 1) return null;
  const sourceRevision = revisionFromLaunchpadUpdatedAt(app.updated_at);
  if (!sourceRevision || !app.status?.trim()) return null;
  return {
    applicationId: app.id.trim(),
    partnerId: app.partner_id.trim(),
    policyId: app.policy_id.trim(),
    policyVersion: app.policy_version,
    status: app.status.trim(),
    sourceRevision,
  };
}

export async function loadPartnerApplicationAuthorityFromSovereignPg(input: {
  partnerId: string;
  applicationId: string;
  env?: Record<string, string | undefined>;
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
    input.env,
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

export async function loadPartnerApplicationAuthority(input: {
  partnerId: string;
  applicationId: string;
  env?: Record<string, string | undefined>;
}): Promise<PartnerApplicationScope | null> {
  const env = input.env ?? process.env;
  const mode = resolveTrustExecutionAuthorityMode(env);
  if (launchpadIsAuthoritativeApplicationScope(mode)) {
    const app = await getLaunchpadApplicationForPartner(input.applicationId, input.partnerId);
    return partnerScopeFromLaunchpadApplication(app);
  }
  return loadPartnerApplicationAuthorityFromSovereignPg(input);
}

/** Optional mirror row — used only to detect conflicts, never to grant authority alone. */
export async function loadOptionalSovereignAuthorityMirror(input: {
  partnerId: string;
  applicationId: string;
  env?: Record<string, string | undefined>;
}): Promise<PartnerApplicationScope | null> {
  const env = input.env ?? process.env;
  if (!launchpadIsAuthoritativeApplicationScope(resolveTrustExecutionAuthorityMode(env))) {
    return null;
  }
  return loadPartnerApplicationAuthorityFromSovereignPg(input);
}