import "server-only";

import type { PoolClient } from "pg";
import type { LaunchpadApplicationRow } from "@/lib/partner/launchpad/types";
import { querySovereignStagingPg, withSovereignStagingPgTransaction } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import {
  inspectInstitutionalAuthorityBinding,
  type InstitutionalAuthorityCode,
  type InstitutionalAuthorityRecord,
} from "./institutionalAuthorityBinding";

type BoundRow = {
  id: string;
  partner_id: string;
  policy_id: string;
  policy_version: number;
  status: string;
  authority_source_revision: string | null;
};

function sovereignFromRow(row: BoundRow): Omit<InstitutionalAuthorityRecord, "sourceRevision"> & {
  sourceRevision: string | null;
} {
  return {
    applicationId: row.id,
    partnerId: row.partner_id,
    policyId: row.policy_id,
    policyVersion: row.policy_version,
    status: row.status,
    sourceRevision: row.authority_source_revision,
    environment: "sandbox",
  };
}

async function loadBoundRowForUpdate(client: PoolClient, applicationId: string): Promise<BoundRow | null> {
  const loaded = await client.query<BoundRow>(
    `select id, partner_id, policy_id, policy_version, status,
            authority_source_revision::text as authority_source_revision
       from public.partner_launchpad_applications
      where id = $1::uuid for update`,
    [applicationId],
  );
  return loaded.rows[0] ?? null;
}

/** Full Launchpad profile from the authoritative store (not inferred from DB shape). */
function launchpadProfileSupportsFullSovereignInsert(
  launchpad: LaunchpadApplicationRow | null | undefined,
  applicationId: string,
): launchpad is LaunchpadApplicationRow {
  if (!launchpad || launchpad.id !== applicationId) return false;
  return Boolean(
    launchpad.public_slug?.trim()
    && launchpad.application_name?.trim()
    && launchpad.display_name?.trim()
    && launchpad.policy_template_id?.trim(),
  );
}

async function insertAuthorityRowFromLaunchpad(
  client: PoolClient,
  launchpad: LaunchpadApplicationRow,
  source: InstitutionalAuthorityRecord,
): Promise<void> {
  await client.query(
    `insert into public.partner_launchpad_applications
       (id, public_slug, partner_id, application_name, display_name, environment,
        policy_id, policy_version, policy_template_id, allowed_return_urls, status,
        idempotency_key, authority_source_revision)
     values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10::text[], $11, $12, $13::timestamptz)
     on conflict (id) do nothing`,
    [
      source.applicationId,
      launchpad.public_slug,
      source.partnerId,
      launchpad.application_name,
      launchpad.display_name,
      launchpad.environment,
      source.policyId,
      source.policyVersion,
      launchpad.policy_template_id,
      launchpad.allowed_return_urls,
      source.status,
      launchpad.idempotency_key,
      source.sourceRevision,
    ],
  );
}

/** Read by application ID, so a row owned by another tenant is visible as a conflict. */
export async function readInstitutionalAuthorityBinding(applicationId: string): Promise<
  (Omit<InstitutionalAuthorityRecord, "sourceRevision"> & { sourceRevision: string | null }) | null
> {
  const result = await querySovereignStagingPg<BoundRow>(
    `select id, partner_id, policy_id, policy_version, status,
            authority_source_revision::text as authority_source_revision
       from public.partner_launchpad_applications where id = $1::uuid limit 1`,
    [applicationId],
  );
  if ("error" in result) throw new Error("institutional_authority_store_unavailable");
  const row = result.rows[0];
  return row ? sovereignFromRow(row) : null;
}

/** Bind only an already authorized Launchpad source. Never replace conflicting authority. */
export async function syncInstitutionalAuthority(input: {
  authorizedApplicationId: string;
  source: InstitutionalAuthorityRecord | null;
  launchpadApplication?: LaunchpadApplicationRow | null;
}): Promise<{ ok: true } | { ok: false; code: InstitutionalAuthorityCode | "institutional_authority_store_unavailable" }> {
  const initial = inspectInstitutionalAuthorityBinding({ ...input, sovereign: null });
  if ("code" in initial) return { ok: false, code: initial.code };
  const source = initial.binding;
  const result = await withSovereignStagingPgTransaction(async (client) => {
    let row = await loadBoundRowForUpdate(client, source.applicationId);
    if (!row) {
      const launchpad = input.launchpadApplication;
      if (launchpadProfileSupportsFullSovereignInsert(launchpad, source.applicationId)) {
        await insertAuthorityRowFromLaunchpad(client, launchpad, source);
      } else {
        await client.query(
          `insert into public.partner_launchpad_applications
             (id, partner_id, policy_id, policy_version, status, authority_source_revision)
           values ($1::uuid, $2, $3, $4, $5, $6::timestamptz)
           on conflict (id) do nothing`,
          [
            source.applicationId,
            source.partnerId,
            source.policyId,
            source.policyVersion,
            source.status,
            source.sourceRevision,
          ],
        );
      }
      row = await loadBoundRowForUpdate(client, source.applicationId);
    }
    if (!row) return { ok: false as const, code: "institutional_authority_missing" as const };

    const inspection = inspectInstitutionalAuthorityBinding({
      authorizedApplicationId: source.applicationId,
      source,
      sovereign: sovereignFromRow(row),
    });
    if (inspection.status === "already_bound") return { ok: true as const };
    if ("code" in inspection) return { ok: false as const, code: inspection.code };
    await client.query(
      `update public.partner_launchpad_applications
          set authority_source_revision = $2::timestamptz
        where id = $1::uuid and authority_source_revision is null`,
      [source.applicationId, source.sourceRevision],
    );
    return { ok: true as const };
  });
  if (!result.ok) {
    console.error("[syncInstitutionalAuthority] transaction failed", result.error);
  }
  return result.ok ? result.value : { ok: false, code: "institutional_authority_store_unavailable" };
}