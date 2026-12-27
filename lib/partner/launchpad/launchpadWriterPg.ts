// FILE: lib/partner/launchpad/launchpadWriterPg.ts
// Launchpad-only writer: prefer the institutional/staging trust-execution pool
// (same resolver as readiness). Do not alter global getAbraxasPgPool routing.

import "server-only";

import type { Pool, PoolClient, QueryResultRow } from "pg";
import { getSovereignStagingPgPool } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { getAbraxasPgPool } from "@/lib/persistence/pgPool";
import {
  resolveTrustExecutionTransactionalPg,
  type TrustExecutionTransactionalPgBinding,
} from "@/lib/persistence/trustExecutionTransactionalPg";

export type LaunchpadWriterPgSource =
  | "institutional_transactional"
  | "abraxas_direct"
  | "unconfigured";

export type LaunchpadWriterPgResolution = {
  pool: Pool | null;
  source: LaunchpadWriterPgSource;
  binding: TrustExecutionTransactionalPgBinding | null;
};

/**
 * Resolve the PostgreSQL pool Launchpad harness + sovereign Launchpad writes use.
 * Prefer the institutional transactional pool already proven by readiness probes.
 */
export function resolveLaunchpadWriterPg(
  env: Record<string, string | undefined> = process.env,
): LaunchpadWriterPgResolution {
  const trust = resolveTrustExecutionTransactionalPg(env);
  const institutionalPool = getSovereignStagingPgPool(env);
  if (institutionalPool) {
    return {
      pool: institutionalPool,
      source: "institutional_transactional",
      binding: trust?.binding ?? null,
    };
  }

  const abraxasPool = getAbraxasPgPool(env);
  if (abraxasPool) {
    return {
      pool: abraxasPool,
      source: "abraxas_direct",
      binding: trust?.binding ?? null,
    };
  }

  return { pool: null, source: "unconfigured", binding: trust?.binding ?? null };
}

export function getLaunchpadWriterPgPool(
  env: Record<string, string | undefined> = process.env,
): Pool | null {
  return resolveLaunchpadWriterPg(env).pool;
}

export function requireLaunchpadWriterPgPool(
  env: Record<string, string | undefined> = process.env,
): Pool {
  const pool = getLaunchpadWriterPgPool(env);
  if (!pool) {
    throw new Error(
      "Launchpad writer PostgreSQL is unconfigured. Bind institutional ABRAXAS_DATABASE_URL "
      + "(ABRAXAS_SOVEREIGN_ENV_CLASS=institutional) or Abraxas direct PostgreSQL.",
    );
  }
  return pool;
}

export async function queryLaunchpadWriterPg<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  env: Record<string, string | undefined> = process.env,
): Promise<{ rows: T[] }> {
  const pool = requireLaunchpadWriterPgPool(env);
  const result = await pool.query<T>(sql, params);
  return { rows: result.rows };
}

export async function withLaunchpadWriterPgTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  env: Record<string, string | undefined> = process.env,
): Promise<T> {
  const pool = requireLaunchpadWriterPgPool(env);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = await fn(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback failure
    }
    throw error;
  } finally {
    client.release();
  }
}
