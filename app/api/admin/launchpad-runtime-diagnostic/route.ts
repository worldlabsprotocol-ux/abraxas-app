import { NextRequest, NextResponse } from "next/server";
import type { Pool } from "pg";
import { resolveStrictProductionAdminAccess } from "@/lib/adminAuth";
import { assertNativeAuthEnabled } from "@/lib/auth/nativeAccount/apiGate";
import { nativeAccountMemoryStoreEnabled } from "@/lib/auth/nativeAccount/featureFlag";
import { getSovereignStagingPgPool } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { getAbraxasPgPool } from "@/lib/persistence/pgPool";
import { isNativeAccountDirectPostgresEnabled } from "@/lib/persistence/nativeAccountPg";
import { requirePersistenceAdmin } from "@/lib/persistence/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const launchpadCatalog = `
SELECT current_database() AS database, session_user, current_user AS role,
       has_schema_privilege(current_user, 'public', 'USAGE') AS schema_usage,
       t.name, c.oid IS NOT NULL AS relation_exists, c.relkind,
       EXISTS (SELECT 1 FROM information_schema.tables i
               WHERE i.table_schema = 'public' AND i.table_name = t.name) AS probe_visible,
       c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced,
       CASE WHEN c.relkind IN ('r', 'p') THEN row_security_active(c.oid) END AS rls_applies,
       CASE WHEN c.relkind IN ('r', 'p') THEN NOT EXISTS (
         SELECT 1 FROM unnest(t.insert_columns) AS required(column_name)
         LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
           AND a.attname = required.column_name AND a.attnum > 0 AND NOT a.attisdropped
         WHERE a.attnum IS NULL OR NOT has_column_privilege(current_user, c.oid, a.attnum, 'INSERT')
       ) END AS can_insert,
       CASE WHEN c.relkind IN ('r', 'p') AND cardinality(t.select_columns) > 0 THEN NOT EXISTS (
         SELECT 1 FROM unnest(t.select_columns) AS required(column_name)
         LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
           AND a.attname = required.column_name AND a.attnum > 0 AND NOT a.attisdropped
         WHERE a.attnum IS NULL OR NOT has_column_privilege(current_user, c.oid, a.attnum, 'SELECT')
       ) END AS can_select_required_columns,
       CASE WHEN c.relkind IN ('r', 'p') AND t.name = 'partner_launchpad_verification_requests'
         THEN COALESCE(has_column_privilege(current_user, c.oid, status.attnum, 'UPDATE'), false)
       END AS can_update_status
FROM (VALUES
  ('partner_launchpad_verification_requests',
    ARRAY['application_id','partner_id','policy_id','policy_version','scenario_id','idempotency_key','status'],
    ARRAY['id','idempotency_key','status']),
  ('partner_launchpad_harness_receipts',
    ARRAY['verification_request_id','receipt_id','application_id','partner_id','policy_id','policy_version','public_payload','signature','expires_at'],
    ARRAY['receipt_id']),
  ('partner_launchpad_usage_events',
    ARRAY['application_id','partner_id','event_kind','metadata'], ARRAY[]::text[])
) AS t(name, insert_columns, select_columns)
LEFT JOIN pg_catalog.pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_catalog.pg_class c ON c.relnamespace = n.oid AND c.relname = t.name
LEFT JOIN pg_catalog.pg_attribute status ON status.attrelid = c.oid
  AND status.attname = 'status' AND status.attnum > 0 AND NOT status.attisdropped
ORDER BY t.name`;

const nativeTables = [
  "abraxas_accounts", "abraxas_account_solana_wallets",
  "abraxas_account_solana_auth_challenges", "abraxas_account_sessions",
] as const;

async function inspectPool(resolve: () => Pool | null) {
  try {
    const pool = resolve();
    if (!pool) return { status: "unconfigured" };
    const { rows } = await pool.query(launchpadCatalog);
    return {
      status: "checked",
      relations: rows.map((row) => ({
        database: row.database,
        session_user: row.session_user,
        role: row.role,
        schema_usage: row.schema_usage,
        name: row.name,
        relation_exists: row.relation_exists,
        relation_kind: row.relkind,
        probe_visible: row.probe_visible,
        rls_enabled: row.rls_enabled,
        rls_forced: row.rls_forced,
        rls_applies: row.rls_applies,
        can_insert: row.can_insert,
        can_select_required_columns: row.can_select_required_columns,
        can_update_status: row.can_update_status,
      })),
    };
  } catch {
    return { status: "query_failed" };
  }
}

async function inspectNativeStorage() {
  try {
    if (assertNativeAuthEnabled()) return { status: "auth_unavailable" };
    if (nativeAccountMemoryStoreEnabled()) return { status: "memory_only" };
    if (isNativeAccountDirectPostgresEnabled()) {
      const pool = getAbraxasPgPool();
      if (!pool) return { status: "unconfigured", backend: "postgres" };
      const { rows } = await pool.query<{ tables_present: boolean; readable: boolean; writable: boolean; challenge_rpc: boolean }>(
        `SELECT count(relation) = cardinality($1::text[]) AS tables_present,
                bool_and(COALESCE(has_table_privilege(current_user, relation, 'SELECT'), false)) AS readable,
                bool_and(COALESCE(has_table_privilege(current_user, relation, 'INSERT'), false)) AS writable,
                EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
                  WHERE p.pronamespace = 'public'::regnamespace
                    AND p.proname = 'abraxas_consume_account_solana_challenge_atomic'
                    AND has_function_privilege(current_user, p.oid, 'EXECUTE')) AS challenge_rpc
           FROM (SELECT to_regclass('public.' || name) AS relation FROM unnest($1::text[]) AS t(name)) objects`,
        [nativeTables],
      );
      const tablesPresent = rows[0]?.tables_present === true;
      return {
        status: "checked", backend: "postgres",
        tables_present: tablesPresent,
        tables_readable: tablesPresent && rows[0]?.readable === true,
        tables_insertable: tablesPresent && rows[0]?.writable === true,
        challenge_rpc_executable: rows[0]?.challenge_rpc === true,
      };
    }
    const persistence = requirePersistenceAdmin();
    const checks = await Promise.all(nativeTables.map((table) =>
      persistence.from(table).select("*", { head: true }).limit(0),
    ));
    return {
      status: "read_check_only", backend: "postgrest",
      tables_readable: checks.every(({ error }) => !error),
    };
  } catch {
    return { status: "query_failed" };
  }
}

export async function GET(req: NextRequest) {
  const respond = (body: unknown, status = 200) =>
    NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  if (process.env.VERCEL_ENV !== "production" || process.env.ABRAXAS_LAUNCHPAD_DIAGNOSTIC !== "1") {
    return respond({ error: "not_found" }, 404);
  }
  try {
    const access = await resolveStrictProductionAdminAccess(req);
    if (!access.authorized) {
      return access.reason === "email_not_allowlisted"
        ? respond({ error: "forbidden" }, 403)
        : respond({ error: "unauthorized" }, 401);
    }
  } catch {
    return respond({ error: "authorization_unavailable" }, 503);
  }
  const institutionalWriter = getSovereignStagingPgPool();
  const [readiness, writer, nativeStorage] = await Promise.all([
    inspectPool(getSovereignStagingPgPool),
    // Prefer the institutional pool harness writes already use; fall back to Abraxas pool.
    inspectPool(institutionalWriter ? () => institutionalWriter : getAbraxasPgPool),
    inspectNativeStorage(),
  ]);
  return respond({
    readiness,
    writer,
    writer_binding: institutionalWriter ? "institutional" : "abraxas",
    native_storage: nativeStorage,
  });
}
