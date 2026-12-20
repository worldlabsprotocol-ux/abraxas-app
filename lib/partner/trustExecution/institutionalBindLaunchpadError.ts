// FILE: lib/partner/trustExecution/institutionalBindLaunchpadError.ts
import { launchpadError } from "@/lib/partner/launchpad/apiHelpers";
import { LAUNCHPAD_PUBLIC_ERRORS } from "@/lib/partner/launchpad/publicErrors";
import type { BindSandboxInstitutionalAuthorityResult } from "./bindSandboxInstitutionalAuthority";

const INSTITUTIONAL_BIND_PUBLIC_CODES = new Set([
  "institutional_authority_missing",
  "institutional_authority_conflict",
  "institutional_authority_stale",
  "institutional_authority_mismatch",
  "institutional_authority_store_unavailable",
]);

/** Surface institutional bind failures with stable public codes (not launchpad_not_configured). */
export function launchpadResponseForSandboxAuthorityBind(
  binding: Extract<BindSandboxInstitutionalAuthorityResult, { ok: false }>,
) {
  if (INSTITUTIONAL_BIND_PUBLIC_CODES.has(binding.code)) {
    return launchpadError(binding.code, 503);
  }
  return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.not_configured, 503, binding.code);
}