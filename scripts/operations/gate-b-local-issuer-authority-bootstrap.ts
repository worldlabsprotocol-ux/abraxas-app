#!/usr/bin/env npx tsx
/**
 * Gate B local issuer-authority bootstrap helper (operator machine only).
 *
 * Default --dry-run: prints env var names, public fingerprints, and steps (no writes).
 * --apply: requires ABRAXAS_GATE_B_LOCAL_ISSUER_BOOTSTRAP_APPROVED=1 and
 *   ABRAXAS_GOVERNANCE_OPERATOR_PG_URL; runs disposable governance witness ceremony
 *   for local Gate B test authority only. Never run on Vercel production.
 *
 *   DOTENV_CONFIG_PATH=.env.local npx tsx scripts/operations/gate-b-local-issuer-authority-bootstrap.ts
 *   DOTENV_CONFIG_PATH=.env.local npx tsx scripts/operations/gate-b-local-issuer-authority-bootstrap.ts --apply --output-dir C:\\AbraxasCustody\\gate-b-local
 */
import { resolve } from "node:path";
import {
  applyGateBLocalIssuerBootstrap,
  loadOperatorProcessEnv,
  planGateBLocalIssuerBootstrap,
} from "./gateBLocalIssuerAuthority";

function parseArgv(argv: string[]): { apply: boolean; outputDir: string | null } {
  const apply = argv.includes("--apply");
  const outIndex = argv.indexOf("--output-dir");
  const raw = outIndex >= 0 ? argv[outIndex + 1] : null;
  const outputDir = raw && !raw.startsWith("--") ? resolve(raw) : null;
  return { apply, outputDir };
}

async function main(): Promise<number> {
  const { env } = loadOperatorProcessEnv();
  const { apply, outputDir } = parseArgv(process.argv.slice(2));

  if (apply && !outputDir) {
    console.error("gate_b_output_dir_required: Pass --output-dir with an absolute directory outside the repository.");
    return 2;
  }

  const plan = planGateBLocalIssuerBootstrap({
    env,
    outputDir,
    apply,
  });

  if (!apply) {
    console.log(JSON.stringify({
      mode: "dry_run",
      misuse_reason: plan.misuse_reason,
      env_var_names: plan.env_var_names,
      public_fingerprints: plan.public_fingerprints,
      registry_json_preview_key_id: plan.registry_json_preview_key_id,
      independent_verifier_pin: plan.independent_verifier_pin,
      steps: plan.steps,
    }, null, 2));
    return plan.misuse_reason ? 2 : 0;
  }

  if (!plan.allowed) {
    console.log(JSON.stringify({
      mode: "apply",
      ok: false,
      reason: plan.refusal_reason,
      misuse_reason: plan.misuse_reason,
    }, null, 2));
    return 2;
  }

  const result = await applyGateBLocalIssuerBootstrap({
    env,
    outputDir: outputDir!,
  });
  if (!result.ok) {
    console.log(JSON.stringify({ mode: "apply", ok: false, reason: result.reason }, null, 2));
    return 2;
  }

  console.log(JSON.stringify({
    mode: "apply",
    ok: !false,
    registry_version: result.registry_version,
    authority_state_digest: result.authority_state_digest,
    independent_verifier_pin: result.independent_verifier_pin,
    wrote_files: result.wrote_files,
    env_var_names_to_copy_into_dotenv_local: plan.env_var_names,
    note: "Copy JWK material from output-dir into .env.local on the operator machine; do not commit.",
  }, null, 2));
  return 0;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});