#!/usr/bin/env npx tsx
/**
 * Operator-only trust-execution transactional probe. Not for public HTTP surfaces.
 * Uses in-process env (e.g. after `vercel env pull` + source). Prints no credentials.
 *
 *   npx tsx scripts/operations/probe-trust-execution-transactional-readonly.ts
 */
import { assessTrustExecutionStoreReadiness } from "@/lib/partner/trustExecution/trustExecutionStoreReadiness";
import { resolveTrustExecutionTransactionalPg } from "@/lib/persistence/trustExecutionTransactionalPg";
import { supabaseProjectRefFromPostgresUrl } from "@/lib/supabase/projectRefs";

function redactedHost(databaseUrl: string | null | undefined): string | null {
  if (!databaseUrl?.trim()) return null;
  try {
    return new URL(databaseUrl.replace(/^postgres(ql)?:/i, "http:")).hostname;
  } catch {
    return "(unparseable)";
  }
}

function missingLaunchpadPersistenceTables(
  readiness: Awaited<ReturnType<typeof assessTrustExecutionStoreReadiness>>,
): string[] {
  const missing: string[] = [];
  if (!readiness.launchpad_verification_requests_table) {
    missing.push("partner_launchpad_verification_requests");
  }
  if (!readiness.harness_receipt_table) missing.push("partner_launchpad_harness_receipts");
  if (!readiness.launchpad_usage_events_table) missing.push("partner_launchpad_usage_events");
  return missing;
}

async function main() {
  const env = process.env;
  const transactional = resolveTrustExecutionTransactionalPg(env);
  const readiness = await assessTrustExecutionStoreReadiness(env);
  const databaseUrl = transactional?.databaseUrl ?? null;

  const report = {
    operator_database_identity: {
      sovereign_database_id: env.ABRAXAS_SOVEREIGN_DATABASE_ID?.trim() ?? null,
      transactional_binding: transactional?.binding ?? null,
      database_host: redactedHost(databaseUrl),
      supabase_project_ref: databaseUrl ? supabaseProjectRefFromPostgresUrl(databaseUrl) : null,
    },
    trust_execution_store: readiness,
    missing_launchpad_persistence_tables: missingLaunchpadPersistenceTables(readiness),
    readiness_gate: {
      scoped_challenge_store_ready: readiness.scoped_challenge_store_ready,
      sandbox_receipt_persistence_ready: readiness.sandbox_receipt_persistence_ready,
    },
    verify_sql: "scripts/operations/verify-migration-159-launchpad-harness-persistence.sql",
    approved_supplement: "scripts/operations/migration-159-launchpad-harness-persistence-supplement.sql",
    production_mutation_required:
      missingLaunchpadPersistenceTables(readiness).length > 0
        ? "Founder approval to run approved_supplement on operator_database_identity.database_host"
        : null,
  };

  console.log(JSON.stringify(report, null, 2));

  const pass =
    readiness.scoped_challenge_store_ready && readiness.sandbox_receipt_persistence_ready;
  process.exit(pass ? 0 : 2);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});