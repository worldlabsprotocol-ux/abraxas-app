// FILE: lib/partner/trustExecution/trustExecutionStoreReadiness.ts
// Read-only operational readiness for wallet authorization + receipt finalize stores.

import { launchpadDurableExecutionStoreReady } from "@/lib/partner/launchpad/launchpadPersistence";
import { getSovereignStagingPgPool } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import {
  resolveTrustExecutionTransactionalPg,
  type TrustExecutionTransactionalPgBinding,
} from "@/lib/persistence/trustExecutionTransactionalPg";

export type TrustExecutionStoreReadiness = {
  configured: boolean;
  binding: TrustExecutionTransactionalPgBinding | null;
  postgres_ping: boolean;
  wallet_challenge_table: boolean;
  challenge_consume_rpc: boolean;
  execution_outcomes_table: boolean;
  harness_receipt_tables: boolean;
  sandbox_receipt_persistence_ready: boolean;
  scoped_challenge_store_ready: boolean;
  detail: string[];
};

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
  const readiness: TrustExecutionStoreReadiness = {
    configured: Boolean(resolved),
    binding: resolved?.binding ?? null,
    postgres_ping: false,
    wallet_challenge_table: false,
    challenge_consume_rpc: false,
    execution_outcomes_table: false,
    harness_receipt_tables: false,
    sandbox_receipt_persistence_ready: launchpadDurableExecutionStoreReady(env),
    scoped_challenge_store_ready: false,
    detail,
  };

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
  readiness.harness_receipt_tables = await probeBoolean(
    `select exists (
       select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'partner_launchpad_signed_receipts'
     ) as ok`,
    env,
  );

  readiness.scoped_challenge_store_ready =
    readiness.postgres_ping
    && readiness.wallet_challenge_table
    && readiness.challenge_consume_rpc
    && readiness.execution_outcomes_table;

  if (!readiness.wallet_challenge_table) {
    detail.push("Missing public.wallet_scoped_trust_challenges — apply migration 159_trust_execution_transactional_state.");
  }
  if (!readiness.challenge_consume_rpc) {
    detail.push("Missing abraxas_consume_wallet_scoped_trust_challenge_atomic — apply migration 159.");
  }
  if (!readiness.execution_outcomes_table) {
    detail.push("Missing wallet_scoped_trust_execution_outcomes — apply migration 159.");
  }
  if (readiness.sandbox_receipt_persistence_ready && !readiness.harness_receipt_tables) {
    detail.push("Harness receipt persistence tables missing on transactional PostgreSQL.");
  }

  return readiness;
}