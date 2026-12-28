#!/usr/bin/env npx tsx
import {
  getSovereignStagingPgPool,
  resolveSovereignStagingDatabaseUrl,
} from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { launchpadUsesInstitutionalHarnessPostgres } from "@/lib/partner/launchpad/launchpadPersistence";
import { parseSovereignEnvClass } from "@/lib/sovereignRuntime/sovereignActivationPolicy";
import { inspectWriter } from "./sovereign-authority-writer-preflight";

async function main() {
  const env = process.env;
  const database = env.ABRAXAS_PREFLIGHT_EXPECTED_DATABASE?.trim();
  const role = env.ABRAXAS_PREFLIGHT_EXPECTED_ROLE?.trim();
  const applicationId = env.ABRAXAS_PREFLIGHT_APPLICATION_ID?.trim();
  const partnerId = env.ABRAXAS_PREFLIGHT_PARTNER_ID?.trim();
  if (!database || !role || !partnerId || !applicationId ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(applicationId)) {
    return { result: "operator_input_missing_or_invalid" };
  }
  if (parseSovereignEnvClass(env) !== "institutional" ||
      !resolveSovereignStagingDatabaseUrl(env) || !launchpadUsesInstitutionalHarnessPostgres(env)) {
    return { result: "institutional_writer_not_selected" };
  }
  const pool = getSovereignStagingPgPool(env);
  if (!pool) return { result: "pool_unavailable" };
  try {
    const { getLaunchpadApplicationForPartner } = await import("@/lib/partner/launchpad/resolveLaunchpadApplication.server");
    return await inspectWriter(pool, { database, role, applicationId, partnerId },
      () => getLaunchpadApplicationForPartner(applicationId, partnerId));
  } finally {
    await pool.end();
  }
}

main().then((report) => {
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.result === "ready" ? 0 : 2);
}).catch(() => {
  console.log(JSON.stringify({ result: "preflight_unavailable" }));
  process.exit(2);
});
