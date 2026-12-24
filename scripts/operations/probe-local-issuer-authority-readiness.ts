#!/usr/bin/env npx tsx
/**
 * Read-only Gate B local issuer-authority readiness probe.
 *
 * Load env (optional file via dotenv-compatible merge):
 *   DOTENV_CONFIG_PATH=.env.local npx tsx scripts/operations/probe-local-issuer-authority-readiness.ts
 *
 * Or with dotenv preload (if installed locally):
 *   DOTENV_CONFIG_PATH=.env.local npx tsx -r dotenv/config scripts/operations/probe-local-issuer-authority-readiness.ts
 *
 * Exit 0: env ready AND continuity row matches current authority digest.
 * Exit 2: blocked (JSON includes reason_codes).
 */
import {
  loadOperatorProcessEnv,
  probeLocalIssuerAuthorityReadiness,
} from "./gateBLocalIssuerAuthority";

async function main(): Promise<number> {
  const { env, dotenv } = loadOperatorProcessEnv();
  const report = await probeLocalIssuerAuthorityReadiness(env, dotenv);
  console.log(JSON.stringify(report, null, 2));
  return report.ok ? 0 : 2;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });