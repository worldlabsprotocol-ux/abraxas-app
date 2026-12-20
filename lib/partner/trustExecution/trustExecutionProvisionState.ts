// FILE: lib/partner/trustExecution/trustExecutionProvisionState.ts
// Deterministic provision vs execution-ready lifecycle (no partial-success traps).

import type { TrustExecutionAuthorityMode } from "./trustExecutionAuthorityMode";
import { launchpadIsAuthoritativeApplicationScope } from "./trustExecutionAuthorityMode";

export type TrustExecutionReadiness =
  /** Scope authority resolved from configured Launchpad store; execution may still need challenge PG. */
  | "provisioned"
  /** Sovereign unified — scope and Launchpad share one PostgreSQL authority store. */
  | "execution_ready_unified";

export type InstitutionalMirrorAttempt =
  | { attempted: false }
  | { attempted: boolean; synced: boolean }
  | { attempted: boolean; synced: false; code: string };

export function buildTrustExecutionProvisionView(input: {
  mode: TrustExecutionAuthorityMode;
  mirror: InstitutionalMirrorAttempt;
}): {
  provision_state: "provisioned";
  trust_execution_authority_source: "launchpad" | "sovereign_pg";
  trust_execution_readiness: TrustExecutionReadiness;
  institutional_mirror: InstitutionalMirrorAttempt;
} {
  const launchpadAuth = launchpadIsAuthoritativeApplicationScope(input.mode);
  return {
    provision_state: "provisioned",
    trust_execution_authority_source: launchpadAuth ? "launchpad" : "sovereign_pg",
    trust_execution_readiness:
      input.mode === "sovereign_launchpad_unified" ? "execution_ready_unified" : "provisioned",
    institutional_mirror: input.mirror,
  };
}