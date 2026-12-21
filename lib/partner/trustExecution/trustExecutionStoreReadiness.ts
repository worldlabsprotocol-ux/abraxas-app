// FILE: lib/partner/trustExecution/trustExecutionStoreReadiness.ts
// Read-only operational readiness for wallet authorization + receipt finalize stores.

import { launchpadDurableExecutionStoreReady } from "@/lib/partner/launchpad/launchpadPersistence";
import { getSovereignStagingPgPool } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import {
  resolveTrustExecutionTransactionalPg,
  type TrustExecutionTransactionalPgBinding,
} from "@/lib/persistence/trustExecutionTransactionalPg";
import { assessTrustExecutionHybridBinding } from "./trustExecutionHybridBinding";
import { supabaseProjectRefFromPostgresUrl } from "@/lib/supabase/projectRefs";

const LAUNCHPAD_PERSISTENCE_SUPPLEMENT =
  "scripts/operations/migration-159-launchpad-harness-persistence-supplement.sql";

export type TrustExecutionStoreReadiness = {
  configured: boolean;
  binding: TrustExecutionTransactionalPgBinding | null;
  /** Sanitized hostname from the resolved transactional URL (no credentials). */
  transactional_host_sanitized: string | null;
  /** Supabase project ref when the transactional URL is Supabase-shaped; else null. */
  transactional_supabase_project_ref: string | null;
  hybrid_binding_ok: boolean;
  postgres_ping: boolean;
  wallet_challenge_table: boolean;
  challenge_consume_rpc: boolean;
  execution_outcomes_table: boolean;
  decision_receipts_table: boolean;
  trust_execution_receipt_link_table: boolean;
  launchpad_verification_requests_table: boolean;
  harness_receipt_table: boolean;
  launchpad_usage_events_table: boolean;
  sandbox_receipt_persistence_ready: boolean;
  scoped_challenge_store_ready: boolean;
  detail: string[];
};

function transactionalHostSanitized(databaseUrl: string | null | undefined): string | null {
  if (!databaseUrl?.trim()) return null;
  try {
    return new URL(databaseUrl.replace(/^postgres(ql)?:/i, "http:")).hostname;
  } catch {
    return null;
  }
}

async function probeBoolean(
  sql: string,
  env: Record<string, string | undefined>,
): Promise<boolean> {
  const pool = getSovereignStagingPgPool(env);
  if (!pool) return false;
  try {
    const result = await pool.query<{ ok: boolean }>(sql);
    return Boolean(result.rows[0]?.ok);
  } catch {
    return false;
  }
}

export async function assessTrustExecutionStoreReadiness(
  env: Record<string, string | undefined> = process.env,
): Promise<TrustExecutionStoreReadiness> {
  const resolved = resolveTrustExecutionTransactionalPg(env);
  const detail: string[] = [];
  const hybridBinding = assessTrustExecutionHybridBinding(env);
  const transactionalUrl = resolved?.databaseUrl ?? null;
  const readiness: TrustExecutionStoreReadiness = {
    configured: Boolean(resolved),
    binding: resolved?.binding ?? null,
    transactional_host_sanitized: transactionalHostSanitized(transactionalUrl),
    transactional_supabase_project_ref: transactionalUrl
      ? supabaseProjectRefFromPostgresUrl(transactionalUrl)
      : null,
    hybrid_binding_ok: hybridBinding.accepted,
    postgres_ping: false,
    wallet_challenge_table: false,
    challenge_consume_rpc: false,
    execution_outcomes_table: false,
    decision_receipts_table: false,
    trust_execution_receipt_link_table: false,
    launchpad_verification_requests_table: false,
    harness_receipt_table: false,
    launchpad_usage_events_table: false,
    sandbox_receipt_persistence_ready: false,
    scoped_challenge_store_ready: false,
    detail,
  };

  if (!hybridBinding.accepted && "code" in hybridBinding) {
    detail.push(`Passport hybrid binding rejected: ${hybridBinding.code}`);
  }

  if (!resolved) {
    detail.push(
      "No durable trust-execution PostgreSQL binding. Configure institutional sovereign PostgreSQL or validated Passport hybrid (ABRAXAS_PASSPORT_TRANSACTION_PG + ABRAXAS_PASSPORT_DATABASE_URL).",
    );
    return readiness;
  }

  const pool = getSovereignStagingPgPool(env);
  if (!pool) {
    detail.push("Transactional PostgreSQL pool refused or unavailable.");
    return readiness;
  }

  try {
    const ping = await pool.query("select 1 as ok");
    readiness.postgres_ping = ping.rows[0]?.ok === 1;
  } catch (e) {
    detail.push(`PostgreSQL ping failed: ${e instanceof Error ? e.message : String(e)}`);
    return readiness;
  }

  readiness.wallet_challenge_table = await probeBoolean(
    `select exists (
       select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'wallet_scoped_trust_challenges'
     ) as ok`,
    env,
  );
  readiness.challenge_consume_rpc = await probeBoolean(
    `select exists (
       select 1 from pg_proc
        where pronamespace = 'public'::regnamespace
          and proname = 'abraxas_consume_wallet_scoped_trust_challenge_atomic'
     ) as ok`,
    env,
  );
  readiness.execution_outcomes_table = await probeBoolean(
    `select exists (
       select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'wallet_scoped_trust_execution_outcomes'
     ) as ok`,
    env,
  );
  readiness.decision_receipts_table = await probeBoolean(
    `select exists (
       select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'decision_receipts'
     ) as ok`,
    env,
  );
  readiness.trust_execution_receipt_link_table = await probeBoolean(
    `select (
       exists (
         select 1 from information_schema.columns
          where table_schema = 'public'
            and table_name = 'partner_launchpad_signed_receipts'
            and column_name = 'receipt_id'
       )
       and not exists (
         select 1 from information_schema.columns
          where table_schema = 'public'
            and table_name = 'partner_launchpad_signed_receipts'
            and column_name = 'public_payload'
       )
     ) as ok`,
    env,
  );
  readiness.launchpad_verification_requests_table = await probeBoolean(
    `select exists (
       select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'partner_launchpad_verification_requests'
     ) as ok`,
    env,
  );
  readiness.harness_receipt_table = await probeBoolean(
    `select exists (
       select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'partner_launchpad_harness_receipts'
     ) as ok`,
    env,
  );
  readiness.launchpad_usage_events_table = await probeBoolean(
    `select exists (
       select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'partner_launchpad_usage_events'
     ) as ok`,
    env,
  );

  readiness.scoped_challenge_store_ready =
    hybridBinding.accepted
    && readiness.postgres_ping
    && readiness.wallet_challenge_table
    && readiness.challenge_consume_rpc
    && readiness.execution_outcomes_table
    && readiness.decision_receipts_table
    && readiness.trust_execution_receipt_link_table;

  const launchpadPersistenceSliceReady =
    readiness.launchpad_verification_requests_table
    && readiness.harness_receipt_table
    && readiness.launchpad_usage_events_table;

  readiness.sandbox_receipt_persistence_ready =
    launchpadDurableExecutionStoreReady(env)
    && readiness.postgres_ping
    && launchpadPersistenceSliceReady;

  if (!readiness.wallet_challenge_table) {
    detail.push("Missing public.wallet_scoped_trust_challenges — apply migration 159.");
  }
  if (!readiness.challenge_consume_rpc) {
    detail.push("Missing abraxas_consume_wallet_scoped_trust_challenge_atomic — apply migration 159.");
  }
  if (!readiness.execution_outcomes_table) {
    detail.push("Missing wallet_scoped_trust_execution_outcomes — apply migration 159.");
  }
  if (!readiness.decision_receipts_table) {
    detail.push("Missing public.decision_receipts (prerequisite migration 033) on transactional database.");
  }
  if (!readiness.trust_execution_receipt_link_table) {
    detail.push(
      "partner_launchpad_signed_receipts must be the trust-execution link shape (receipt_id → decision_receipts), not harness denormalized columns.",
    );
  }
  if (!readiness.launchpad_verification_requests_table) {
    detail.push(
      `Missing public.partner_launchpad_verification_requests — required before harness receipts (dependency-ordered ${LAUNCHPAD_PERSISTENCE_SUPPLEMENT}).`,
    );
  }
  if (!readiness.harness_receipt_table) {
    detail.push(
      `Missing public.partner_launchpad_harness_receipts — apply dependency-ordered ${LAUNCHPAD_PERSISTENCE_SUPPLEMENT} on the transactional database (not the deprecated harness-only supplement).`,
    );
  }
  if (!readiness.launchpad_usage_events_table) {
    detail.push(
      `Missing public.partner_launchpad_usage_events — required for recordSovereignVerificationRun (${LAUNCHPAD_PERSISTENCE_SUPPLEMENT}).`,
    );
  }
  if (
    launchpadDurableExecutionStoreReady(env)
    && readiness.harness_receipt_table
    && !launchpadPersistenceSliceReady
  ) {
    detail.push(
      "Harness or sibling launchpad persistence tables incomplete — run verify-migration-159-launchpad-harness-persistence.sql before applying DDL.",
    );
  }

  return readiness;
}