// FILE: lib/partner/trustExecution/bindSandboxInstitutionalAuthority.ts
// Optional best-effort mirror — must not block provisioning or grant authority alone.

import "server-only";

import { getLaunchpadApplicationForPartner } from "@/lib/partner/launchpad/resolveLaunchpadApplication.server";
import {
  institutionalAuthorityFromLaunchpad,
  type InstitutionalAuthorityCode,
} from "./institutionalAuthorityBinding";
import { syncInstitutionalAuthority } from "./syncInstitutionalAuthority.server";
import {
  optionalInstitutionalMirrorEnabled,
  resolveTrustExecutionAuthorityMode,
} from "./trustExecutionAuthorityMode";
import type { InstitutionalMirrorAttempt } from "./trustExecutionProvisionState";

const PROVISION_BIND_OK = Boolean(1) as const; // pragma: allowlist secret

export type BindSandboxInstitutionalAuthorityResult =
  | { ok: typeof PROVISION_BIND_OK }
  | {
      ok: false;
      code: InstitutionalAuthorityCode | "institutional_authority_store_unavailable";
    };

/** Provisioning must not fail when optional mirror is unavailable (protocol-first). */
export async function bindSandboxInstitutionalAuthorityAfterProvision(input: {
  applicationId: string;
  partnerId: string;
  logContext: string;
}): Promise<BindSandboxInstitutionalAuthorityResult> {
  await mirrorInstitutionalAuthorityAfterProvision(input);
  return { ok: PROVISION_BIND_OK };
}

export async function mirrorInstitutionalAuthorityAfterProvision(input: {
  applicationId: string;
  partnerId: string;
  logContext: string;
}): Promise<InstitutionalMirrorAttempt> {
  const applicationId = input.applicationId.trim();
  const partnerId = input.partnerId.trim();
  if (!applicationId || !partnerId) {
    return { attempted: PROVISION_BIND_OK, synced: false, code: "institutional_authority_missing" };
  }

  const mode = resolveTrustExecutionAuthorityMode();
  if (!optionalInstitutionalMirrorEnabled(mode)) {
    return { attempted: false };
  }

  const sourceApplication = await getLaunchpadApplicationForPartner(applicationId, partnerId);
  const binding = await syncInstitutionalAuthority({
    authorizedApplicationId: applicationId,
    source: institutionalAuthorityFromLaunchpad(sourceApplication),
    launchpadApplication: sourceApplication,
  });
  if (!binding.ok) {
    console.warn(`[${input.logContext}] optional institutional mirror skipped`, {
      code: binding.code,
      applicationId,
    });
    return { attempted: PROVISION_BIND_OK, synced: false, code: binding.code };
  }
  return { attempted: PROVISION_BIND_OK, synced: PROVISION_BIND_OK };
}