// FILE: lib/partner/launchpad/launchpadPersistence.ts

import { passportHybridPostgresConfigured } from "@/lib/persistence/passportHybridPostgres";
import { isNativeAccountDirectPostgresEnabled } from "@/lib/persistence/nativeAccountPg";
import { isSovereignNativeAccountMode } from "@/lib/persistence/sovereignNativeAccount";
import { resolveTrustExecutionTransactionalPg } from "@/lib/persistence/trustExecutionTransactionalPg";

export function launchpadUsesSovereignPostgres(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isSovereignNativeAccountMode(env) && isNativeAccountDirectPostgresEnabled(env);
}

/** Durable Launchpad harness receipts and trust-execution transactional state. */
export function launchpadDurableExecutionStoreReady(
  env: Record<string, string | undefined> = process.env,
): boolean {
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