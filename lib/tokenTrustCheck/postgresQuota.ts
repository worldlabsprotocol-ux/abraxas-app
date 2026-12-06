import "server-only";
import { X509Certificate } from "node:crypto";
import { Pool, type PoolClient } from "pg";

let pool: Pool | undefined;

type QuotaStage = "configuration" | "connect" | "query" | "response" | "idle";

function reportFailure(stage: QuotaStage, error?: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  const message = error instanceof Error ? error.message : "";
  let category: string = stage;
  if (typeof code === "string") {
    if (/^(ERR_TLS_|ERR_SSL_|CERT_|SELF_SIGNED_|DEPTH_ZERO_|UNABLE_TO_)/.test(code)) category = "tls";
    else if (/^28[A-Z0-9]{3}$/.test(code)) category = "authentication";
    else if (code === "42501") category = "permission";
    else if (code === "57014" || code === "ETIMEDOUT") category = "timeout";
    else if (/^(08[A-Z0-9]{3}|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|EAI_AGAIN|EPIPE)$/.test(code)) category = "connection";
    else if (stage === "query" && /^[0-9][A-Z0-9]{4}$/.test(code)) category = "sql";
  }
  if (/^(timeout exceeded when trying to connect|query read timeout|connection terminated due to connection timeout)$/i.test(message)) {
    category = "timeout";
  }
  console.warn("[Token Trust Check] PostgreSQL quota unavailable", { stage, category });
}

function getPool(connectionString: string): Pool {
  if (pool) return pool;
  const url = new URL(connectionString);
  if (url.search || url.hash) throw new Error("Invalid quota connection options");
  const ca = process.env.TOKEN_TRUST_CHECK_QUOTA_CA_PEM?.trim();
  if (ca && !new X509Certificate(ca).ca) throw new Error("Invalid quota certificate authority");
  pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    max: 2,
    connectionTimeoutMillis: 2000,
    statement_timeout: 2000,
    query_timeout: 2500,
  });
  pool.on("error", (error) => reportFailure("idle", error));
  return pool;
}

export async function reservePostgresTokenAssessment(connectionString: string) {
  let stage: QuotaStage = "configuration";
  let client: PoolClient | undefined;
  let discard = false;
  try {
    const quotaPool = getPool(connectionString);
    stage = "connect";
    client = await quotaPool.connect();
    stage = "query";
    const { rows } = await client.query<{ allowed: boolean; retry_after_sec: number }>(
      "SELECT allowed, retry_after_sec FROM token_trust_quota.reserve()",
    );
    stage = "response";
    const result = rows[0];
    if (rows.length !== 1 || typeof result?.allowed !== "boolean" ||
        !Number.isInteger(result.retry_after_sec) ||
        (result.allowed ? result.retry_after_sec !== 0 : result.retry_after_sec < 1 || result.retry_after_sec > 86400)) {
      throw new Error("Invalid token assessment quota response");
    }
    return { allowed: result.allowed, retryAfterSec: result.retry_after_sec };
  } catch (error) {
    discard = stage === "query";
    reportFailure(stage, error);
    throw new Error("PostgreSQL token assessment quota unavailable");
  } finally {
    client?.release(discard);
  }
}
