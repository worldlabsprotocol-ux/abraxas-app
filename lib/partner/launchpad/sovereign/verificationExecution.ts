// FILE: lib/partner/launchpad/sovereign/verificationExecution.ts
import "server-only";

import type { PoolClient } from "pg";
import { institutionalAuthorityFromLaunchpad } from "@/lib/partner/trustExecution/institutionalAuthorityBinding";
import { withSovereignStagingPgTransaction } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { launchpadUsesInstitutionalHarnessPostgres } from "@/lib/partner/launchpad/launchpadPersistence";
import { recordLaunchpadActivityEvent } from "@/lib/partner/launchpad/launchpadActivityRecording";
import { withAbraxasPgTransaction } from "@/lib/persistence/pgPool";
import type { PartnerHarnessCaseResult } from "@/lib/partner/launchpad/partnerTestHarness";
import type { LaunchpadApplicationRow } from "@/lib/partner/launchpad/types";
import { pgInsertLaunchpadActivity } from "@/lib/partner/launchpad/sovereign/launchpadPgStore";

export const VERIFICATION_REQUEST_UPSERT_SQL = `insert into public.partner_launchpad_verification_requests as existing
        (application_id, partner_id, policy_id, policy_version, scenario_id, idempotency_key, status)
       values ($1::uuid, $2, $3, $4, $5, $6, 'completed')
       on conflict (idempotency_key) do update set status = excluded.status
       where existing.application_id = excluded.application_id
         and existing.partner_id = excluded.partner_id
         and existing.policy_id = excluded.policy_id
         and existing.policy_version = excluded.policy_version
         and existing.scenario_id = excluded.scenario_id
       returning existing.id`;

export async function recordSovereignVerificationRun(input: {
  app: LaunchpadApplicationRow;
  partnerId: string;
  scenarioId: string;
  harness: PartnerHarnessCaseResult;
  idempotencyKey?: string;
}): Promise<{ verificationRequestId: string; receiptId: string | null }> {
  if (input.app.partner_id !== input.partnerId) throw new Error("harness_application_binding_unavailable");
  const persistence = input.harness.persistence;

  const institutional = launchpadUsesInstitutionalHarnessPostgres();
  const authority = institutional ? institutionalAuthorityFromLaunchpad(input.app) : null;
  if (institutional && (!authority || authority.status !== "active" || authority.partnerId !== input.partnerId || !persistence || !input.idempotencyKey)) {
    throw new Error("harness_persistence_unavailable");
  }
  const write = async (client: PoolClient) => {
    if (authority) {
      const application = await client.query<{ authorized: boolean }>(
        `select public.abraxas_lock_launchpad_harness_authority($1::uuid,$2,$3,$4,$5::timestamptz) as authorized`,
        [authority.applicationId, authority.partnerId, authority.policyId, authority.policyVersion,
          authority.sourceRevision],
      );
      if (application.rows[0]?.authorized !== true) throw new Error("harness_application_binding_unavailable");
    }
    const req = await client.query<{ id: string }>(
      VERIFICATION_REQUEST_UPSERT_SQL,
      [
        input.app.id,
        input.partnerId,
        input.app.policy_id,
        input.app.policy_version,
        input.scenarioId,
        input.idempotencyKey ?? null,
      ],
    );
    const requestId = req.rows[0]?.id;
    if (!requestId) throw new Error("verification_request_failed");

    if (persistence) {
      const receipt = await client.query(
        `insert into public.partner_launchpad_harness_receipts
          (verification_request_id, receipt_id, application_id, partner_id, policy_id, policy_version,
           public_payload, signature, expires_at)
         values ($1::uuid, $2, $3::uuid, $4, $5, $6, $7::jsonb, $8, $9::timestamptz)
         on conflict (receipt_id) do nothing`,
        [
          requestId,
          persistence.receipt_id,
          input.app.id,
          input.partnerId,
          input.app.policy_id,
          input.app.policy_version,
          JSON.stringify(persistence.public_payload),
          persistence.signature,
          persistence.expires_at,
        ],
      );
      if (institutional && receipt.rowCount === 0) {
        const existing = await client.query(
          `select receipt_id from public.partner_launchpad_harness_receipts
            where receipt_id = $1 and verification_request_id = $2::uuid and application_id = $3::uuid
              and partner_id = $4 and policy_id = $5 and policy_version = $6 and public_payload = $7::jsonb
              and signature = $8 and revoked_at is null`,
          [persistence.receipt_id, requestId, input.app.id, input.partnerId, input.app.policy_id,
            input.app.policy_version, JSON.stringify(persistence.public_payload), persistence.signature],
        );
        if (existing.rowCount !== 1) throw new Error("harness_receipt_binding_unavailable");
        return { verificationRequestId: requestId, recorded: false };
      }
    }

    await client.query(
      `insert into public.partner_launchpad_usage_events (application_id, partner_id, event_kind, metadata)
       values ($1::uuid, $2, 'verification_harness', $3::jsonb)`,
      [
        input.app.id,
        input.partnerId,
        JSON.stringify({ scenario_id: input.scenarioId, passed: input.harness.passed }),
      ],
    );

    return { verificationRequestId: requestId, recorded: true };
  };

  let outcome: { verificationRequestId: string; recorded: boolean };
  if (institutional) {
    const result = await withSovereignStagingPgTransaction(write);
    if (!result.ok) throw new Error("harness_persistence_unavailable");
    outcome = result.value;
  } else {
    outcome = await withAbraxasPgTransaction(write);
  }

  if (!outcome.recorded) return { verificationRequestId: outcome.verificationRequestId, receiptId: persistence?.receipt_id ?? null };
  const recordActivity = institutional ? recordLaunchpadActivityEvent : pgInsertLaunchpadActivity;
  await recordActivity({
    applicationId: input.app.id,
    partnerId: input.partnerId,
    eventType: input.harness.passed ? "receipt_verified" : "verification_failed",
    publicCode: input.harness.passed
      ? `harness_${input.scenarioId}_pass`
      : `harness_${input.scenarioId}_fail`,
    metadata: {
      scenario: input.scenarioId,
      simulated: false,
      harness: true,
      passed: input.harness.passed,
      receipt_id: persistence?.receipt_id ?? null,
    },
  });

  return {
    verificationRequestId: outcome.verificationRequestId,
    receiptId: persistence?.receipt_id ?? null,
  };
}
