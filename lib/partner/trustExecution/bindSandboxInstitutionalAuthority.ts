// FILE: lib/partner/trustExecution/bindSandboxInstitutionalAuthority.ts
// Bind a freshly provisioned sandbox application to the trust-execution store (Launchpad parity).

import "server-only";

import { getLaunchpadApplicationForPartner } from "@/lib/partner/launchpad/resolveLaunchpadApplication.server";
import {
  institutionalAuthorityFromLaunchpad,
  type InstitutionalAuthorityCode,
} from "./institutionalAuthorityBinding";
import { syncInstitutionalAuthority } from "./syncInstitutionalAuthority.server";

export type BindSandboxInstitutionalAuthorityResult =
  | { ok: true }
  | {
      ok: false;
      code: InstitutionalAuthorityCode | "institutional_authority_store_unavailable";
    };

/** After provisionLaunchpadSandbox succeeds — same boundary as POST /api/launchpad/applications. */
export async function bindSandboxInstitutionalAuthorityAfterProvision(input: {
  applicationId: string;
  partnerId: string;
  logContext: string;
}): Promise<BindSandboxInstitutionalAuthorityResult> {
  const applicationId = input.applicationId.trim();
  const partnerId = input.partnerId.trim();
  if (!applicationId || !partnerId) {
    return { ok: false, code: "institutional_authority_missing" };
  }

  const sourceApplication = await getLaunchpadApplicationForPartner(applicationId, partnerId);
  const binding = await syncInstitutionalAuthority({
    authorizedApplicationId: applicationId,
    source: institutionalAuthorityFromLaunchpad(sourceApplication),
    launchpadApplication: sourceApplication,
  });
  if (!binding.ok) {
    console.error(`[${input.logContext}] sandbox authority binding failed`, {
      code: binding.code,
      applicationId,
    });
    return binding;
  }
  return { ok: true };
}