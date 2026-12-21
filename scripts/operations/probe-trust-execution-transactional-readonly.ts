#!/usr/bin/env npx tsx
/**
 * Read-only trust-execution transactional schema probe (operator / founder).
 * Uses in-process env (e.g. after `vercel env pull` + source). Prints no credentials.
 *
 *   npx tsx scripts/operations/probe-trust-execution-transactional-readonly.ts
 */
import { assessTrustExecutionStoreReadiness } from "@/lib/partner/trustExecution/trustExecutionStoreReadiness";
import { resolveTrustExecutionTransactionalPg } from "@/lib/persistence/trustExecutionTransactionalPg";

async function main() {
  const env = process.env;
  const transactional = resolveTrustExecutionTransactionalPg(env);
  const readiness = await assessTrustExecutionStoreReadiness(env);

  const report = {
    transactional_binding: transactional?.binding ?? null,
    trust_execution_store: readiness,
    readiness_gate: {
      scoped_challenge_store_ready: readiness.scoped_challenge_store_ready,
      sandbox_receipt_persistence_ready: readiness.sandbox_receipt_persistence_ready,
    },
    verify_sql: "scripts/operations/verify-migration-159-launchpad-harness-persistence.sql",
    approved_supplement: "scripts/operations/migration-159-launchpad-harness-persistence-supplement.sql",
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