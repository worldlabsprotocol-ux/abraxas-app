// FILE: lib/partner/launchpad/launchpadPersistence.ts

import { passportHybridPostgresConfigured } from "@/lib/persistence/passportHybridPostgres";
import { isNativeAccountDirectPostgresEnabled } from "@/lib/persistence/nativeAccountPg";
import { isSovereignNativeAccountMode } from "@/lib/persistence/sovereignNativeAccount";

export function launchpadUsesSovereignPostgres(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isSovereignNativeAccountMode(env) && isNativeAccountDirectPostgresEnabled(env);
}

/** Durable Launchpad harness receipts and trust-execution transactional state. */
export function launchpadDurableExecutionStoreReady(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return launchpadUsesSovereignPostgres(env) || passportHybridPostgresConfigured(env);
}
