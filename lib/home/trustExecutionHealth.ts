// FILE: lib/home/trustExecutionHealth.ts
// Client-safe parsing for /api/sovereign/health trust_execution_store (homepage gating only).

export type TrustExecutionStoreHealth = {
  configured?: boolean;
  scoped_challenge_store_ready?: boolean;
  harness_receipt_table?: boolean;
  sandbox_receipt_persistence_ready?: boolean;
};

export function isTrustExecutionSandboxDegraded(
  store: TrustExecutionStoreHealth | undefined,
): boolean {
  if (!store) return !0;
  if (store.configured === false) return !0;
  if (store.scoped_challenge_store_ready !== !0) return !0;
  if (store.harness_receipt_table !== !0) return !0;
  if (store.sandbox_receipt_persistence_ready !== !0) return !0;
  return !1;
}