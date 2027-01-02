// FILE: lib/partner/launchpad/launchpadPersistence.ts

import { blocksHostedPreviewPersistence } from "@/lib/persistence/hostedPreviewPolicy";
import { isPassportDirectPostgresEnabled } from "@/lib/persistence/env";
import { parseSovereignEnvClass } from "@/lib/sovereignRuntime/sovereignActivationPolicy";
import { passportHybridPostgresConfigured } from "@/lib/persistence/passportHybridPostgres";
import { isNativeAccountDirectPostgresEnabled } from "@/lib/persistence/nativeAccountPg";
import { isSovereignNativeAccountMode } from "@/lib/persistence/sovereignNativeAccount";
import { resolveTrustExecutionTransactionalPg } from "@/lib/persistence/trustExecutionTransactionalPg";

export function launchpadUsesSovereignPostgres(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isSovereignNativeAccountMode(env) && isNativeAccountDirectPostgresEnabled(env);
}

/** Institutional harness storage when the existing application store stays on PostgREST. */
export function launchpadUsesInstitutionalHarnessPostgres(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return parseSovereignEnvClass(env) === "institutional"
    && !isPassportDirectPostgresEnabled(env)
    && !isNativeAccountDirectPostgresEnabled(env)
    && !passportHybridPostgresConfigured(env);
}

/** Durable Launchpad harness receipts and trust-execution transactional state. */
export function launchpadDurableExecutionStoreReady(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (blocksHostedPreviewPersistence(env)) return false;
  if (launchpadUsesSovereignPostgres(env) || passportHybridPostgresConfigured(env)) {
    return Boolean(launchpadUsesSovereignPostgres(env) || passportHybridPostgresConfigured(env));
  }
  const resolved = resolveTrustExecutionTransactionalPg(env);
  if (!resolved) return false;
  return (
    resolved.binding === "institutional"
    || resolved.binding === "staging"
    || resolved.binding === "passport_hybrid"
    || resolved.binding === "passport_sovereign"
  );
}