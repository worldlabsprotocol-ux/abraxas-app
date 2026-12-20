// FILE: lib/partner/trustExecution/trustExecutionHybridBinding.ts
// Fail closed when Passport hybrid does not match Launchpad PostgREST project scope.

import { passportTransactionPgExplicitlyEnabled } from "@/lib/persistence/env";
import { resolveTrustExecutionTransactionalPg } from "@/lib/persistence/trustExecutionTransactionalPg";
import { validatePassportHybridPostgresBinding } from "@/lib/persistence/passportHybridPostgres";

export type TrustExecutionHybridBindingStatus =
  | { accepted: boolean; mode: "not_hybrid" | "hybrid_validated"; postgrest_project_ref?: string }
  | { accepted: boolean; code: string };

export function assessTrustExecutionHybridBinding(
  env: Record<string, string | undefined> = process.env,
): TrustExecutionHybridBindingStatus {
  const hybridRequested = passportTransactionPgExplicitlyEnabled(env);
  const validation = validatePassportHybridPostgresBinding(env);
  if (hybridRequested && !validation.ok) {
    return { accepted: !1, code: validation.code };
  }
  const resolved = resolveTrustExecutionTransactionalPg(env);
  if (!resolved || resolved.binding !== "passport_hybrid") {
    return { accepted: !0, mode: "not_hybrid" };
  }
  if (!validation.ok) {
    return { accepted: !1, code: validation.code };
  }
  if (validation.binding_mode === "disposable_local_test") {
    return { accepted: !0, mode: "hybrid_validated" };
  }
  return {
    accepted: !0,
    mode: "hybrid_validated",
    postgrest_project_ref: validation.postgrest_project_ref,
  };
}