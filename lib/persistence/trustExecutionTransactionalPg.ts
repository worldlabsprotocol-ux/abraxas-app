// FILE: lib/persistence/trustExecutionTransactionalPg.ts
// Durable wallet authorization + sandbox receipt state — institutional PG or validated Passport hybrid.

import { blocksHostedPreviewPersistence } from "@/lib/persistence/hostedPreviewPolicy";
import {
  isPassportDirectPostgresEnabled,
  resolvePassportDirectPostgresUrl,
} from "@/lib/persistence/env";
import {
  passportHybridPostgresConfigured,
  resolveHybridPassportExplicitDatabaseUrl,
  validatePassportHybridPostgresBinding,
} from "@/lib/persistence/passportHybridPostgres";
import { parseSovereignEnvClass } from "@/lib/sovereignRuntime/sovereignActivationPolicy";
import { SOVEREIGN_STAGING_PG_URL_ENV } from "@/lib/persistence/boundary/config";

export type TrustExecutionTransactionalPgBinding =
  | "institutional"
  | "staging"
  | "disposable"
  | "passport_hybrid"
  | "passport_sovereign";

export type TrustExecutionTransactionalPgResolution = {
  databaseUrl: string;
  binding: TrustExecutionTransactionalPgBinding;
};

function resolveInstitutionalOrStagingSovereignUrl(
  env: Record<string, string | undefined>,
): string | null {
  const envClass = parseSovereignEnvClass(env);
  if (envClass === "institutional") {
    return env.ABRAXAS_DATABASE_URL?.trim() || null;
  }
  if (envClass === "staging") {
    return (
      env[SOVEREIGN_STAGING_PG_URL_ENV]?.trim()
      ?? env.ABRAXAS_DATABASE_URL?.trim()
      ?? env.ABRAXAS_SOVEREIGN_PG_URL?.trim()
      ?? null
    );
  }
  if (envClass === "disposable") {
    return env.ABRAXAS_DISPOSABLE_PG_TEST_URL?.trim() || null;
  }
  return null;
}

/** Resolves the PostgreSQL target for one-time authorization + receipt finalize paths. */
export function resolveTrustExecutionTransactionalPg(
  env: Record<string, string | undefined> = process.env,
): TrustExecutionTransactionalPgResolution | null {
  if (blocksHostedPreviewPersistence(env)) return null;
  const sovereignUrl = resolveInstitutionalOrStagingSovereignUrl(env);
  if (sovereignUrl) {
    const envClass = parseSovereignEnvClass(env);
    const binding: TrustExecutionTransactionalPgBinding =
      envClass === "institutional"
        ? "institutional"
        : envClass === "staging"
          ? "staging"
          : "disposable";
    return { databaseUrl: sovereignUrl, binding };
  }

  if (passportHybridPostgresConfigured(env)) {
    const url = resolveHybridPassportExplicitDatabaseUrl(env);
    if (url) return { databaseUrl: url, binding: "passport_hybrid" };
  }

  if (isPassportDirectPostgresEnabled(env)) {
    const url = resolvePassportDirectPostgresUrl(env);
    if (url) return { databaseUrl: url, binding: "passport_sovereign" };
  }

  return null;
}

export function trustExecutionTransactionalPgConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return resolveTrustExecutionTransactionalPg(env) !== null;
}

/** Hybrid binding already validated project-ref alignment; skip sovereign isolation refusals. */
export function trustExecutionUsesPassportHybridBinding(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return validatePassportHybridPostgresBinding(env).ok;
}