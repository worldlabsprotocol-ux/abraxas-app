// FILE: lib/partner/trustExecution/ensureCommittedReceiptLaunchpadBinding.ts
// Repair the Launchpad receipt binding for an already-committed sovereign outcome.
// Only runs after the same continuity join used by export load — never invents authority.

import "server-only";

import { getLaunchpadApplicationForPartner } from "@/lib/partner/launchpad/resolveLaunchpadApplication.server";
import { querySovereignStagingPg, withSovereignStagingPgTransaction } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { institutionalAuthorityFromLaunchpad } from "./institutionalAuthorityBinding";
import { syncInstitutionalAuthority } from "./syncInstitutionalAuthority.server";
import {
  launchpadIsAuthoritativeApplicationScope,
  resolveTrustExecutionAuthorityMode,
} from "./trustExecutionAuthorityMode";

export type EnsureCommittedReceiptLaunchpadBindingResult =
  | { ok: true; repaired: boolean }
  | { ok: false; code: string };

/**
 * Ensures partner_launchpad_signed_receipts exists for a receipt that already passed
 * loadCommittedTrustExecutionReceiptForExport continuity. Fail closed if Launchpad
 * (when authoritative) or the transactional store cannot establish the binding.
 */
export async function ensureCommittedReceiptLaunchpadBinding(input: {
  receiptId: string;
  applicationId: string;
  partnerId: string;
  policyId: string;
  policyVersion: number;
  env?: Record<string, string | undefined>;
}): Promise<EnsureCommittedReceiptLaunchpadBindingResult> {
  const env = input.env ?? process.env;
  const continuity = await querySovereignStagingPg<{ receipt_id: string }>(
    `select r.id as receipt_id
     from public.decision_receipts r
     join public.wallet_scoped_trust_execution_outcomes o on o.receipt_id = r.id
     join public.wallet_scoped_trust_challenges c on c.id = o.challenge_id
     where r.id = $1
       and r.issuance_finalized_at is not null
       and o.application_id = $2::uuid
       and o.partner_id = $3
       and o.partner_id = r.partner_id
       and c.partner_id = o.partner_id and c.application_id = o.application_id
       and c.policy_id = r.policy_id and c.policy_version = r.policy_version
       and c.authorization_ref = o.authorization_ref and c.consumed_at is not null
       and c.subject_pseudonym_id = r.subject_pseudonym_id
       and o.decision_result = r.decision_result
       and r.policy_id = $4 and r.policy_version = $5
     limit 1`,
    [
      input.receiptId,
      input.applicationId,
      input.partnerId,
      input.policyId,
      input.policyVersion,
    ],
    env,
  );
  if ("error" in continuity) {
    return { ok: false, code: "validity_store_unavailable" };
  }
  if (!continuity.rows[0]) {
    return { ok: false, code: "committed_receipt_continuity_missing" };
  }

  const mode = resolveTrustExecutionAuthorityMode(env);
  if (launchpadIsAuthoritativeApplicationScope(mode)) {
    const launchpad = await getLaunchpadApplicationForPartner(input.applicationId, input.partnerId);
    const source = institutionalAuthorityFromLaunchpad(launchpad);
    if (!source || source.status !== "active") {
      return { ok: false, code: "application_unbound" };
    }
    if (source.policyId !== input.policyId || source.policyVersion !== input.policyVersion) {
      return { ok: false, code: "application_mismatch" };
    }
    const synced = await syncInstitutionalAuthority({
      authorizedApplicationId: input.applicationId,
      source,
      launchpadApplication: launchpad,
    });
    if (!synced.ok) {
      return { ok: false, code: synced.code };
    }
  } else {
    const app = await querySovereignStagingPg<{ status: string; partner_id: string }>(
      `select status, partner_id from public.partner_launchpad_applications
        where id = $1::uuid limit 1`,
      [input.applicationId],
      env,
    );
    if ("error" in app) return { ok: false, code: "validity_store_unavailable" };
    const row = app.rows[0];
    if (!row || row.partner_id !== input.partnerId || row.status !== "active") {
      return { ok: false, code: "application_unbound" };
    }
  }

  const existing = await querySovereignStagingPg<{ application_id: string; partner_id: string }>(
    `select application_id::text as application_id, partner_id
       from public.partner_launchpad_signed_receipts where receipt_id = $1 limit 1`,
    [input.receiptId],
    env,
  );
  if ("error" in existing) return { ok: false, code: "validity_store_unavailable" };
  const binding = existing.rows[0];
  if (binding) {
    if (
      binding.partner_id !== input.partnerId
      || String(binding.application_id) !== input.applicationId
    ) {
      return { ok: false, code: "application_mismatch" };
    }
    return { ok: true, repaired: false };
  }

  const inserted = await withSovereignStagingPgTransaction(async (client) => {
    const link = await client.query(
      `insert into public.partner_launchpad_signed_receipts (receipt_id, application_id, partner_id)
       values ($1, $2::uuid, $3)
       on conflict (receipt_id) do nothing
       returning receipt_id`,
      [input.receiptId, input.applicationId, input.partnerId],
    );
    if ((link.rowCount ?? 0) > 0) return { repaired: true as const };
    const again = await client.query<{ application_id: string; partner_id: string }>(
      `select application_id::text as application_id, partner_id
         from public.partner_launchpad_signed_receipts where receipt_id = $1`,
      [input.receiptId],
    );
    const row = again.rows[0];
    if (!row) return { ok: false as const, code: "application_unbound" };
    if (row.partner_id !== input.partnerId || String(row.application_id) !== input.applicationId) {
      return { ok: false as const, code: "application_mismatch" };
    }
    return { repaired: false as const };
  }, env);

  if (!inserted.ok) return { ok: false, code: "validity_store_unavailable" };
  if ("code" in inserted.value) {
    const code = inserted.value.code;
    if (typeof code !== "string" || !code) {
      return { ok: false, code: "application_unbound" };
    }
    return { ok: false, code };
  }
  return { ok: true, repaired: inserted.value.repaired };
}
