// FILE: lib/persistence/boundary/verticalSlice/applicationScopeRead.ts
// Launchpad application scope — binding from transactional PG; application status from the
// configured authority source (Launchpad when split/authoritative, else sovereign PG).

import {
  deriveApplicationScopeFromAuthoritativeFacts,
} from "@/lib/decisionReceipts/currentValidity/applicationScopeContract";
import { querySovereignStagingPg } from "../sovereignStagingPg.runtime";
import {
  launchpadIsAuthoritativeApplicationScope,
  resolveTrustExecutionAuthorityMode,
} from "@/lib/partner/trustExecution/trustExecutionAuthorityMode";

export type SovereignApplicationScopeEvaluation = {
  scope_required: boolean;
  store_available: boolean;
  application_scope_satisfied: boolean;
  reasons: string[];
};

type ApplicationRow = { status: string; partner_id: string };
type BindingRow = { application_id: string; partner_id: string; revoked_at: string | null };

async function loadApplicationAuthorityFacts(input: {
  expectedApplicationId: string;
  partnerId: string;
  env: Record<string, string | undefined>;
}): Promise<
  | {
    store_available: true;
    application_row_present: boolean;
    application_partner_id: string | null;
    application_status: string | null;
  }
  | { store_available: false }
> {
  const mode = resolveTrustExecutionAuthorityMode(input.env);
  if (launchpadIsAuthoritativeApplicationScope(mode)) {
    try {
      const { loadPartnerApplicationAuthority } = await import(
        "@/lib/partner/trustExecution/partnerApplicationAuthority"
      );
      const scope = await loadPartnerApplicationAuthority({
        partnerId: input.partnerId,
        applicationId: input.expectedApplicationId,
        env: input.env,
      });
      return {
        store_available: true,
        application_row_present: Boolean(scope),
        application_partner_id: scope?.partnerId ?? null,
        application_status: scope?.status ?? null,
      };
    } catch {
      return { store_available: false };
    }
  }

  const appResult = await querySovereignStagingPg<ApplicationRow>(
    `select status, partner_id from public.partner_launchpad_applications
      where id = $1::uuid limit 1`,
    [input.expectedApplicationId],
    input.env,
  );
  if ("error" in appResult) return { store_available: false };
  const appRow = appResult.rows[0];
  return {
    store_available: true,
    application_row_present: Boolean(appRow),
    application_partner_id: appRow?.partner_id ?? null,
    application_status: appRow?.status ?? null,
  };
}

export async function evaluateApplicationScopeOnSovereignPg(input: {
  receiptId: string;
  partnerId: string;
  expectedApplicationId?: string | null;
  env?: Record<string, string | undefined>;
}): Promise<SovereignApplicationScopeEvaluation> {
  const expected = input.expectedApplicationId?.trim() ?? "";
  if (!expected) {
    return {
      scope_required: false,
      store_available: true,
      application_scope_satisfied: true,
      reasons: [],
    };
  }

  const env = input.env ?? process.env;

  const appFacts = await loadApplicationAuthorityFacts({
    expectedApplicationId: expected,
    partnerId: input.partnerId,
    env,
  });
  if (!appFacts.store_available) {
    return {
      scope_required: true,
      store_available: false,
      application_scope_satisfied: false,
      reasons: ["validity_store_unavailable"],
    };
  }

  const bindingResult = await querySovereignStagingPg<BindingRow>(
    `select application_id, partner_id, revoked_at from public.partner_launchpad_signed_receipts
      where receipt_id = $1 limit 1`,
    [input.receiptId],
    env,
  );
  if ("error" in bindingResult) {
    return {
      scope_required: true,
      store_available: false,
      application_scope_satisfied: false,
      reasons: ["validity_store_unavailable"],
    };
  }

  const binding = bindingResult.rows[0];
  const decision = deriveApplicationScopeFromAuthoritativeFacts({
    expectedApplicationId: expected,
    receiptPartnerId: input.partnerId,
    store_available: true,
    facts: {
      application_row_present: appFacts.application_row_present,
      application_partner_id: appFacts.application_partner_id,
      application_status: appFacts.application_status,
      binding_row_present: Boolean(binding),
      binding_application_id: binding ? String(binding.application_id) : null,
      binding_partner_id: binding?.partner_id ?? null,
      binding_revoked_at: binding?.revoked_at ?? null,
    },
  });

  return {
    scope_required: true,
    store_available: decision.store_available,
    application_scope_satisfied: decision.application_scope_satisfied,
    reasons: decision.reasons,
  };
}
