// FILE: lib/partner/trustExecution/trustExecutionAuthorityMode.ts
// Explicit authority source selection — no silent fallback between conflicting stores.

import { launchpadUsesSovereignPostgres } from "@/lib/partner/launchpad/launchpadPersistence";
import { getSovereignStagingPgPool } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { parseSovereignEnvClass } from "@/lib/sovereignRuntime/sovereignActivationPolicy";

export type TrustExecutionAuthorityMode =
  /** Launchpad and trust execution share sovereign PostgreSQL. */
  | "sovereign_launchpad_unified"
  /** Launchpad PostgREST is the sole scope authority; optional PG may exist for challenges only. */
  | "launchpad_postgrest_authoritative"
  /** Split: Launchpad PostgREST provisions; institutional PG may hold optional mirror + challenge store. */
  | "split_launchpad_authoritative";

function launchpadPostgrestConfigured(env: Record<string, string | undefined>): boolean {
  return Boolean(
    env.ABRAXAS_POSTGREST_URL?.trim()
    || env.NEXT_PUBLIC_SUPABASE_URL?.trim(),
  );
}

export function resolveTrustExecutionAuthorityMode(
  env: Record<string, string | undefined> = process.env,
): TrustExecutionAuthorityMode {
  if (launchpadUsesSovereignPostgres(env)) {
    return "sovereign_launchpad_unified";
  }
  const poolAvailable = Boolean(getSovereignStagingPgPool(env));
  if (poolAvailable && !launchpadPostgrestConfigured(env)) {
    // Disposable/staging proofs and PG-only processes: sovereign PostgreSQL is authoritative.
    return "sovereign_launchpad_unified";
  }
  if (poolAvailable && launchpadPostgrestConfigured(env)) {
    const envClass = parseSovereignEnvClass(env);
    if (envClass === "institutional") {
      return "split_launchpad_authoritative";
    }
    return "sovereign_launchpad_unified";
  }
  if (poolAvailable) {
    return "split_launchpad_authoritative";
  }
  return "launchpad_postgrest_authoritative";
}

/** Application scope for execution resolves from Launchpad, not sovereign mirror. */
export function launchpadIsAuthoritativeApplicationScope(mode: TrustExecutionAuthorityMode): boolean {
  return mode === "launchpad_postgrest_authoritative" || mode === "split_launchpad_authoritative";
}

/** Best-effort mirror to institutional PG (never grants authority on its own). */
export function optionalInstitutionalMirrorEnabled(mode: TrustExecutionAuthorityMode): boolean {
  return mode === "sovereign_launchpad_unified" || mode === "split_launchpad_authoritative";
}