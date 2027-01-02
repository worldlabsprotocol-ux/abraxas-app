// FILE: lib/persistence/boundary/trustDistribution/statusVersionCheckpoint.ts
// Monotonic status_version for signed status statements — sovereign PG or Demo operational Postgres.

import { blocksHostedPreviewPersistence } from "@/lib/persistence/hostedPreviewPolicy";
import { supabaseProjectRefFromPostgresUrl } from "@/lib/supabase/projectRefs";
import { querySovereignStagingPg } from "../sovereignStagingPg.runtime";
import pg from "pg";
import type { Pool } from "pg";
import { assertNotProductionSupabaseProject } from "../isolationGuard";
import { persistenceUsesDirectPostgres } from "@/lib/persistence/env";
import { getPersistenceAdmin } from "@/lib/persistence/admin";

const DEMO_OPERATIONAL_PROJECT_REF = "ocntwbxarpjeixdnzide";

let operationalPool: Pool | null = null;

function resolveOperationalDemoDatabaseUrl(
  env: Record<string, string | undefined>,
): string | null {
  const url =
    env.ABRAXAS_DATABASE_URL?.trim()
    ?? env.SUPABASE_DB_URL?.trim()
    ?? env.DATABASE_URL?.trim()
    ?? null;
  if (!url) return null;
  if (assertNotProductionSupabaseProject(url)) return null;
  const ref = supabaseProjectRefFromPostgresUrl(url);
  if (ref !== DEMO_OPERATIONAL_PROJECT_REF) return null;
  return url;
}

function getOperationalDemoPgPool(env: Record<string, string | undefined>): Pool | null {
  if (blocksHostedPreviewPersistence(env)) return null;
  const url = resolveOperationalDemoDatabaseUrl(env);
  if (!url) return null;
  if (!operationalPool) {
    operationalPool = new pg.Pool({
      connectionString: url,
      max: 2,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return operationalPool;
}

/** Demo operational store via atomic PostgREST RPC (no direct Postgres URL). */
async function bumpCheckpointViaOperationalPostgrest(
  receiptId: string,
): Promise<number | { error: string }> {
  const client = getPersistenceAdmin();
  if (!client) return { error: "operational_postgrest_unavailable" };

  const trimmed = receiptId.trim();
  if (!trimmed) return { error: "receipt_id_required" };

  const { data, error } = await client.rpc("bump_portable_export_status_checkpoint", {
    p_receipt_id: trimmed,
  });

  if (error) {
    if (error.code === "PGRST202" || error.message.includes("Could not find the function")) {
      return { error: "status_checkpoint_rpc_missing" };
    }
    if (error.code === "PGRST205" || error.message.includes("does not exist")) {
      return { error: "status_checkpoint_table_missing" };
    }
    return { error: error.message };
  }

  const version = typeof data === "number" ? data : Number(data);
  return Number.isInteger(version) && version > 0
    ? version
    : { error: "status_checkpoint_unavailable" };
}

async function bumpCheckpointOnPool(
  pool: Pool,
  receiptId: string,
  table: "sovereign_receipt_status_checkpoints" | "portable_export_status_checkpoints",
): Promise<number | { error: string }> {
  try {
    const result = await pool.query<{ status_version: number }>(
      `insert into public.${table} (receipt_id, status_version)
       values ($1, 1)
       on conflict (receipt_id) do update
         set status_version = public.${table}.status_version + 1
       returning status_version`,
      [receiptId],
    );
    return result.rows[0]?.status_version ?? 1;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("does not exist")) {
      return { error: "status_checkpoint_table_missing" };
    }
    return { error: message };
  }
}

export async function nextSignedStatusVersion(input: {
  receiptId: string;
  env?: Record<string, string | undefined>;
  sovereignOnly?: boolean;
}): Promise<number | { error: string }> {
  const env = input.env ?? process.env;

  if (!input.sovereignOnly && persistenceUsesDirectPostgres(env)) {
    try {
      const { queryAbraxasPg } = await import("@/lib/persistence/pgPool");
      const { rows } = await queryAbraxasPg<{ status_version: number }>(
        `insert into public.portable_export_status_checkpoints (receipt_id, status_version)
         values ($1, 1) on conflict (receipt_id) do update
         set status_version = public.portable_export_status_checkpoints.status_version + 1
         returning status_version`, [input.receiptId], env,
      );
      const version = rows[0]?.status_version;
      return Number.isInteger(version) && version > 0
        ? version : { error: "status_checkpoint_unavailable" };
    } catch {
      return { error: "status_checkpoint_unavailable" };
    }
  }

  const sovereign = await querySovereignStagingPg<{ status_version: number }>(
    `insert into public.sovereign_receipt_status_checkpoints (receipt_id, status_version)
     values ($1, 1)
     on conflict (receipt_id) do update
       set status_version = public.sovereign_receipt_status_checkpoints.status_version + 1
     returning status_version`,
    [input.receiptId],
    env,
  );
  if (!("error" in sovereign)) {
    return sovereign.rows[0]?.status_version ?? 1;
  }
  if (input.sovereignOnly) return { error: "status_checkpoint_unavailable" };

  const demoPool = getOperationalDemoPgPool(env);
  if (demoPool) {
    let bumped = await bumpCheckpointOnPool(
      demoPool,
      input.receiptId,
      "portable_export_status_checkpoints",
    );
    if (typeof bumped !== "number" && bumped.error === "status_checkpoint_table_missing") {
      bumped = await bumpCheckpointOnPool(
        demoPool,
        input.receiptId,
        "sovereign_receipt_status_checkpoints",
      );
    }
    if (typeof bumped === "number") return bumped;
    if (bumped.error !== "status_checkpoint_table_missing") {
      return { error: bumped.error };
    }
  }

  const postgrestBump = await bumpCheckpointViaOperationalPostgrest(input.receiptId);
  if (typeof postgrestBump === "number") return postgrestBump;
  if (
    postgrestBump.error !== "status_checkpoint_table_missing"
    && postgrestBump.error !== "operational_postgrest_unavailable"
  ) {
    return { error: postgrestBump.error };
  }

  return { error: sovereign.error ?? "status_checkpoint_unavailable" };
}

export function resetOperationalDemoPgPoolForTests(): void {
  if (operationalPool) void operationalPool.end().catch(() => undefined);
  operationalPool = null;
}
