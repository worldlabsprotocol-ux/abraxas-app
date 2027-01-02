// FILE: lib/partner/trustExecution/loadTrustExecutionOutcomeReceipt.ts

import type { CustomerReceiptPage, CustomerReceiptSummary } from "./customerReceiptHistory";
import type { DecisionReceiptRecord, EvaluatedClaimRef } from "@/lib/decisionReceipts/types";
import { mapReceiptRow } from "@/lib/decisionReceipts/mapReceiptRow";
import { normalizeDecisionReceiptTimestamp } from "@/lib/decisionReceipts/canonical";

function normalizeIso(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) return text;
  return new Date(parsed).toISOString();
}

function parseClaimRefs(raw: unknown): EvaluatedClaimRef[] {
  if (typeof raw === "string") {
    return JSON.parse(raw) as EvaluatedClaimRef[];
  }
  if (Array.isArray(raw)) return raw as EvaluatedClaimRef[];
  return [];
}

function mapSovereignReceiptRow(row: Record<string, unknown>): DecisionReceiptRecord {
  const claimRefs = parseClaimRefs(row.evaluated_claim_refs).map((ref) => ({
    ...ref,
    issued_at: normalizeDecisionReceiptTimestamp(ref.issued_at),
    expires_at: ref.expires_at ? normalizeDecisionReceiptTimestamp(ref.expires_at) : null,
  }));
  const mapped = mapReceiptRow({
    ...row,
    evaluated_claim_refs: claimRefs,
    evaluated_at: normalizeDecisionReceiptTimestamp(String(normalizeIso(row.evaluated_at) ?? row.evaluated_at)),
    expires_at: row.expires_at
      ? normalizeDecisionReceiptTimestamp(String(normalizeIso(row.expires_at)))
      : null,
    created_at: normalizeIso(row.created_at) ?? row.created_at,
    issuance_finalized_at: row.issuance_finalized_at
      ? normalizeDecisionReceiptTimestamp(String(normalizeIso(row.issuance_finalized_at)))
      : null,
  });
  return mapped;
}
import { querySovereignStagingPg } from "@/lib/persistence/boundary/sovereignStagingPg";
import { ScopedChallengeStoreUnavailableError } from "@/lib/auth/walletAuthorization/errors";

const committedReceiptScope = `
     from public.decision_receipts r
     join public.wallet_scoped_trust_execution_outcomes o on o.receipt_id = r.id
     join public.wallet_scoped_trust_challenges c on c.id = o.challenge_id
     where r.issuance_finalized_at is not null
           and o.partner_id = r.partner_id
           and c.partner_id = o.partner_id and c.application_id = o.application_id
           and c.policy_id = r.policy_id and c.policy_version = r.policy_version
           and c.authorization_ref = o.authorization_ref and c.consumed_at is not null
           and c.subject_pseudonym_id = r.subject_pseudonym_id
           and o.decision_result = r.decision_result`;

/** Public export reads only canonical receipts committed by a scoped execution. */
export async function loadCommittedTrustExecutionReceiptForExport(receiptId: string): Promise<{
  record: DecisionReceiptRecord;
  applicationId: string;
} | null> {
  const result = await querySovereignStagingPg<Record<string, unknown>>(
    `select r.*, o.application_id::text as export_application_id
     ${committedReceiptScope} and r.id = $1
     limit 2`,
    [receiptId],
  );
  if ("error" in result) throw new ScopedChallengeStoreUnavailableError(result.error);
  if (result.rows.length > 1) throw new ScopedChallengeStoreUnavailableError("ambiguous_receipt_binding");
  const row = result.rows[0];
  return row ? { record: mapSovereignReceiptRow(row), applicationId: String(row.export_application_id) } : null;
}

export async function loadTrustExecutionOutcomeReceipt(input: {
  authorizationRef: string;
  partnerId: string;
  applicationId: string;
  challengeId: string;
  policyId: string;
  policyVersion: number;
  subjectPseudonymId: string;
}): Promise<DecisionReceiptRecord | null> {
  const outcome = await querySovereignStagingPg<{
    receipt_id: string;
    partner_id: string;
    application_id: string;
    challenge_id: string;
  }>(
    `select receipt_id, partner_id, application_id, challenge_id
     from public.wallet_scoped_trust_execution_outcomes
     where authorization_ref = $1
     limit 1`,
    [input.authorizationRef],
  );
  if ("error" in outcome) throw new ScopedChallengeStoreUnavailableError(outcome.error);
  const row = outcome.rows[0];
  if (!row?.receipt_id) return null;

  if (
    row.partner_id !== input.partnerId
    || row.application_id !== input.applicationId
    || row.challenge_id !== input.challengeId
  ) {
    throw new ScopedChallengeStoreUnavailableError("outcome_binding_mismatch");
  }

  const receipt = await querySovereignStagingPg<Record<string, unknown>>(
    `select * from public.decision_receipts where id = $1 limit 1`,
    [row.receipt_id],
  );
  if ("error" in receipt) throw new ScopedChallengeStoreUnavailableError(receipt.error);
  const mapped = receipt.rows[0] ? mapSovereignReceiptRow(receipt.rows[0]) : null;
  if (!mapped) return null;

  if (
    mapped.partner_id !== input.partnerId
    || mapped.policy_id !== input.policyId
    || mapped.policy_version !== input.policyVersion
    || mapped.subject_pseudonym_id !== input.subjectPseudonymId
  ) {
    throw new ScopedChallengeStoreUnavailableError("committed_receipt_scope_mismatch");
  }

  return mapped;
}

/** Customer history shares the public export’s committed-outcome binding. */
export async function listCommittedCustomerReceipts(input: {
  partnerId: string;
  applicationId: string;
  cursor: string | null;
  limit: number;
}): Promise<CustomerReceiptPage> {
  const result = await querySovereignStagingPg<CustomerReceiptSummary>(
    `select r.id, o.challenge_id, c.action, r.decision_result as decision,
           case when r.revoked_at is not null or r.status = 'revoked' then 'revoked'
                when r.status = 'expired' or r.expires_at <= now() then 'expired'
                else 'recorded' end as status,
           to_char(o.finalized_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as recorded_at,
           case when r.decision_context = 'sandbox_only' then 'sandbox' else 'production' end as environment
     ${committedReceiptScope}
     and o.partner_id = $1 and o.application_id = $2
     and ($3::text is null or (o.finalized_at, o.challenge_id) < (
       select pivot.finalized_at, pivot.challenge_id
       from public.wallet_scoped_trust_execution_outcomes pivot
       where pivot.partner_id = $1 and pivot.application_id = $2 and pivot.challenge_id = $3
     ))
     order by o.finalized_at desc, o.challenge_id desc
     limit $4`,
    [input.partnerId, input.applicationId, input.cursor, input.limit + 1],
  );
  if ("error" in result) throw new ScopedChallengeStoreUnavailableError(result.error);
  const receipts = result.rows.slice(0, input.limit);
  return {
    receipts,
    next_cursor: result.rows.length > input.limit ? receipts.at(-1)?.challenge_id ?? null : null,
  };
}
