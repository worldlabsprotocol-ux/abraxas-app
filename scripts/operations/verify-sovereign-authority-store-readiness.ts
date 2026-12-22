#!/usr/bin/env npx tsx
/**
 * Read-only preflight for trust-execution authority bind (Production operator).
 * Requires sovereign env vars; prints no credentials or connection strings.
 *
 *   vercel env pull --environment=production .env.production.local
 *   set -a && source .env.production.local && set +a
 *   npx tsx scripts/operations/verify-sovereign-authority-store-readiness.ts
 */
import {
  classifySovereignStagingProbeFailure,
  explainSovereignStagingPoolRefusal,
  getSovereignStagingPgPool,
  querySovereignStagingPg,
  resolveSovereignStagingDatabaseUrl,
} from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { assessTrustExecutionStoreReadiness } from "@/lib/partner/trustExecution/trustExecutionStoreReadiness";
import { resolveTrustExecutionTransactionalPg } from "@/lib/persistence/trustExecutionTransactionalPg";
import { validateSovereignDatabaseIdentity } from "@/lib/sovereignRuntime/sovereignActivationPolicy";

const env = process.env;

function redactedHost(databaseUrl: string): string {
  try {
    return new URL(databaseUrl.replace(/^postgres(ql)?:/i, "http:")).hostname;
  } catch {
    return "(unparseable)";
  }
}

const stagingUrl = resolveSovereignStagingDatabaseUrl(env);
const identityErr = validateSovereignDatabaseIdentity(env);
const policyRefusal = stagingUrl ? explainSovereignStagingPoolRefusal(stagingUrl, env) : null;

const report = {
  sovereign_env_class: env.ABRAXAS_SOVEREIGN_ENV_CLASS?.trim() ?? null,
  sovereign_database_id: env.ABRAXAS_SOVEREIGN_DATABASE_ID?.trim() ?? null,
  persistence_backend: env.ABRAXAS_PERSISTENCE_BACKEND?.trim() ?? "supabase_postgrest (default)",
  sovereign_native_account: env.ABRAXAS_SOVEREIGN_NATIVE_ACCOUNT?.trim() ?? null,
  database_host: stagingUrl ? redactedHost(stagingUrl) : null,
  database_identity_ok: identityErr === null,
  database_identity_issue: identityErr?.code ?? null,
  pool_refusal_code: policyRefusal?.code ?? (stagingUrl ? null : "missing_staging_url"),
  pool_failure_kind: null as string | null,
  pool_available: false,
  postgres_ping: false,
  table_partner_launchpad_applications: false,
  column_authority_source_revision: false,
  launchpad_table_readable: false,
  migration_013_ready: false,
  institutional_bind_ready: false,
  detail: [] as string[],
};

async function main() {
  const transactional = resolveTrustExecutionTransactionalPg(env);
  if (transactional) {
    report.detail.push(`Transactional binding: ${transactional.binding}`);
  }

  const storeReadiness = await assessTrustExecutionStoreReadiness(env);
  if (!storeReadiness.scoped_challenge_store_ready) {
    report.detail.push(...storeReadiness.detail);
  }

  if (!stagingUrl && transactional?.binding === "passport_hybrid") {
    report.pool_available = Boolean(getSovereignStagingPgPool(env));
    report.institutional_bind_ready = storeReadiness.scoped_challenge_store_ready;
    console.log(
      JSON.stringify(
        { ...report, trust_execution_store: storeReadiness },
        null,
        2,
      ),
    );
    process.exit(report.institutional_bind_ready ? 0 : 2);
  }

  if (!stagingUrl) {
    report.pool_failure_kind = "configuration_missing";
    report.detail.push(
      "Set ABRAXAS_DATABASE_URL for institutional sovereign staging, or enable validated Passport hybrid (ABRAXAS_PASSPORT_TRANSACTION_PG + ABRAXAS_PASSPORT_DATABASE_URL).",
    );
    console.log(JSON.stringify(report, null, 2));
    process.exit(2);
  }

  report.pool_failure_kind = classifySovereignStagingProbeFailure({
    databaseUrl: stagingUrl,
    env,
    policyRefusal,
  });
  if (policyRefusal) {
    report.detail.push(`Pool refused (policy_refusal): ${policyRefusal.code} — ${policyRefusal.message}`);
    console.log(JSON.stringify(report, null, 2));
    process.exit(2);
  }

  const pool = getSovereignStagingPgPool(env);
  report.pool_available = Boolean(pool);
  if (!pool) {
    report.detail.push("getSovereignStagingPgPool returned null.");
    console.log(JSON.stringify(report, null, 2));
    process.exit(2);
  }

  try {
    const ping = await pool.query("select 1 as ok");
    report.postgres_ping = ping.rows[0]?.ok === 1;
  } catch (e) {
    const pingError = e instanceof Error ? e.message : String(e);
    report.pool_failure_kind = "connection_failure";
    report.detail.push(`Ping failed (connection_failure): ${pingError}`);
    console.log(JSON.stringify(report, null, 2));
    process.exit(2);
  }

  const tables = await pool.query<{ ok: boolean }>(
    `select exists (
       select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'partner_launchpad_applications'
     ) as ok`,
  );
  report.table_partner_launchpad_applications = Boolean(tables.rows[0]?.ok);

  const col = await pool.query<{ ok: boolean }>(
    `select exists (
       select 1 from information_schema.columns
        where table_schema = 'public'
          and table_name = 'partner_launchpad_applications'
          and column_name = 'authority_source_revision'
     ) as ok`,
  );
  report.column_authority_source_revision = Boolean(col.rows[0]?.ok);
  report.migration_013_ready = report.column_authority_source_revision;

  if (report.table_partner_launchpad_applications) {
    try {
      await pool.query(
        `select id, partner_id, authority_source_revision
           from public.partner_launchpad_applications limit 1`,
      );
      report.launchpad_table_readable = true; // pragma: allowlist secret
    } catch (e) {
      report.detail.push(`Select failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  } else {
    report.detail.push("Missing public.partner_launchpad_applications — run sovereign migrations.");
  }

  const bindProbe = await querySovereignStagingPg<{ c: number }>(
    `select count(*)::int as c from public.partner_launchpad_applications`,
  );
  if ("error" in bindProbe) {
    report.detail.push(`querySovereignStagingPg: ${bindProbe.error}`);
  } else {
    report.detail.push(`partner_launchpad_applications rows: ${bindProbe.rows[0]?.c ?? "?"}`);
  }

  report.institutional_bind_ready =
    report.postgres_ping
    && report.table_partner_launchpad_applications
    && report.column_authority_source_revision
    && report.launchpad_table_readable;

  console.log(JSON.stringify(report, null, 2));
  process.exit(report.institutional_bind_ready ? 0 : 2);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});