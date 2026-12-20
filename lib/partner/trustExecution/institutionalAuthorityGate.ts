// FILE: lib/partner/trustExecution/institutionalAuthorityGate.ts
// Fail closed at execution — one authoritative scope source; optional mirror conflict detection only.

import {
  agreeInstitutionalAuthority,
  type InstitutionalAuthorityCode,
  type InstitutionalAuthorityRecord,
} from "./institutionalAuthorityBinding";
import {
  loadOptionalSovereignAuthorityMirror,
  loadPartnerApplicationAuthority,
} from "./partnerApplicationAuthority";
import type { PartnerApplicationScope } from "./trustExecutionTypes";
import {
  launchpadIsAuthoritativeApplicationScope,
  resolveTrustExecutionAuthorityMode,
} from "./trustExecutionAuthorityMode";

function institutionalRecordFromScope(scope: PartnerApplicationScope): InstitutionalAuthorityRecord {
  return {
    applicationId: scope.applicationId,
    partnerId: scope.partnerId,
    policyId: scope.policyId,
    policyVersion: scope.policyVersion,
    status: scope.status,
    sourceRevision: scope.sourceRevision ?? "",
    environment: "sandbox",
  };
}

export async function requireBoundInstitutionalAuthority(input: {
  authorizedApplicationId: string;
  source: InstitutionalAuthorityRecord | null;
  env?: Record<string, string | undefined>;
}): Promise<
  | { ok: true; binding: InstitutionalAuthorityRecord }
  | { ok: false; code: InstitutionalAuthorityCode }
> {
  if (!input.source) return { ok: false, code: "institutional_authority_missing" };
  if (input.source.applicationId !== input.authorizedApplicationId.trim()) {
    return { ok: false, code: "institutional_authority_mismatch" };
  }

  const env = input.env ?? process.env;
  const mode = resolveTrustExecutionAuthorityMode(env);
  const scope = await loadPartnerApplicationAuthority({
    partnerId: input.source.partnerId,
    applicationId: input.source.applicationId,
    env,
  });
  if (!scope || !scope.sourceRevision) {
    return { ok: false, code: "institutional_authority_missing" };
  }
  if (scope.status !== "active") {
    return { ok: false, code: "institutional_authority_mismatch" };
  }

  const primary = agreeInstitutionalAuthority({
    source: input.source,
    sovereign: institutionalRecordFromScope(scope),
  });
  if (!primary.ok) return primary;

  if (launchpadIsAuthoritativeApplicationScope(mode)) {
    const mirror = await loadOptionalSovereignAuthorityMirror({
      partnerId: input.source.partnerId,
      applicationId: input.source.applicationId,
      env,
    });
    if (mirror?.sourceRevision) {
      const mirrorAgree = agreeInstitutionalAuthority({
        source: input.source,
        sovereign: institutionalRecordFromScope(mirror),
      });
      if (!mirrorAgree.ok) return mirrorAgree;
    }
  }

  return primary;
}