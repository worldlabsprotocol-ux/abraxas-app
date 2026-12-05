import "server-only";
import { Pool } from "pg";

let pool: Pool | undefined;

export async function reservePostgresTokenAssessment(connectionString: string) {
  if (!pool) {
    pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: true },
      max: 2,
      connectionTimeoutMillis: 2000,
      statement_timeout: 2000,
      query_timeout: 2500,
    });
    pool.on("error", () => { /* The next reservation will reconnect or fail closed. */ });
  }
  const { rows } = await pool.query<{ allowed: boolean; retry_after_sec: number }>(
    "SELECT allowed, retry_after_sec FROM token_trust_quota.reserve()",
  );
  const result = rows[0];
  if (rows.length !== 1 || typeof result?.allowed !== "boolean" ||
      !Number.isInteger(result.retry_after_sec) ||
      (result.allowed ? result.retry_after_sec !== 0 : result.retry_after_sec < 1 || result.retry_after_sec > 86400)) {
    throw new Error("Invalid token assessment quota response");
  }
  return { allowed: result.allowed, retryAfterSec: result.retry_after_sec };
}
