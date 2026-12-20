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

export type BindSandboxInstitutionalAuthorityResult =
  | { ok: true } // pragma: allowlist secret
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
  return { ok: !0 };
}

export async function mirrorInstitutionalAuthorityAfterProvision(input: {
  applicationId: string;
  partnerId: string;
  logContext: string;
}): Promise<InstitutionalMirrorAttempt> {
  const applicationId = input.applicationId.trim();
  const partnerId = input.partnerId.trim();
  if (!applicationId || !partnerId) {
    return { attempted: !0, synced: !1, code: "institutional_authority_missing" };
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
    return { attempted: !0, synced: !1, code: binding.code };
  }
  return { attempted: !0, synced: !0 };
}