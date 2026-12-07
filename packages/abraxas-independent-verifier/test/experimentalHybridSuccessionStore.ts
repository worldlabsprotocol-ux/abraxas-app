import { createHash } from "node:crypto";
import { Client } from "pg";
import { canonicalizeJson } from "../src/canonical";
import type { Pair, Pin } from "../src/experimentalHybrid";
import { identifier } from "../src/experimentalHybrid";
import { validSuccessionPin, verifyHybridSuccessionChain } from "../src/experimentalHybridSuccession";

export function fixtureClient(connection: string): Client {
  const url = new URL(connection);
  if (url.protocol !== "postgresql:" || url.hostname !== "127.0.0.1" ||
      url.pathname !== "/token_trust_quota_test" || url.search || url.hash) throw Error("disposable database required");
  return new Client({ connectionString: url.href });
}

export const schema = `
  CREATE SCHEMA pq_succession_fixture;
  REVOKE ALL ON SCHEMA pq_succession_fixture FROM PUBLIC;
  CREATE TABLE pq_succession_fixture.pins (scope text PRIMARY KEY, pin jsonb NOT NULL);
  CREATE TABLE pq_succession_fixture.approvals (scope text NOT NULL, approval_id text NOT NULL, PRIMARY KEY (scope, approval_id));
`;

// The relying party must authenticate and retain this outside the restore domain.
type Checkpoint = { pin: Pin; consumedApprovals: readonly string[] };

function scope(pin: Pin): string {
  return createHash("sha256").update(canonicalizeJson(pin.context)).digest("hex");
}

function validCheckpoint(value: Checkpoint): boolean {
  return validSuccessionPin(value.pin) && Array.isArray(value.consumedApprovals) &&
    value.consumedApprovals.every(identifier) && new Set(value.consumedApprovals).size === value.consumedApprovals.length;
}

function sorted(approvals: readonly string[]): string {
  return JSON.stringify([...approvals].sort());
}

/** Missing, restored or unsynchronized state is never usable for authorization. */
export async function readAtCheckpoint(client: Client, checkpoint: Checkpoint): Promise<Pin | null> {
  if (!validCheckpoint(checkpoint)) return null;
  const result = await client.query<{ pin: unknown; approvals: string[] }>(
    `SELECT pin, ARRAY(SELECT approval_id FROM pq_succession_fixture.approvals WHERE scope = $1) AS approvals
     FROM pq_succession_fixture.pins WHERE scope = $1`, [scope(checkpoint.pin)],
  );
  const state = result.rows[0];
  return validSuccessionPin(state?.pin) && canonicalizeJson(state.pin) === canonicalizeJson(checkpoint.pin) &&
    sorted(state.approvals) === sorted(checkpoint.consumedApprovals) ? checkpoint.pin : null;
}

/** Recovery requires the fresh authenticated checkpoint and its consumed-approval ledger. */
export async function installCheckpoint(client: Client, checkpoint: Checkpoint, onApplied?: () => Promise<void>): Promise<boolean> {
  if (!validCheckpoint(checkpoint)) return false;
  const id = scope(checkpoint.pin);
  await client.query("BEGIN");
  try {
    const result = await client.query(
      `INSERT INTO pq_succession_fixture.pins AS existing (scope, pin) VALUES ($1, $2::jsonb)
       ON CONFLICT (scope) DO UPDATE SET pin = EXCLUDED.pin
       WHERE (existing.pin->>'epoch')::bigint < (EXCLUDED.pin->>'epoch')::bigint OR existing.pin = EXCLUDED.pin`,
      [id, JSON.stringify(checkpoint.pin)],
    );
    if (result.rowCount === 1) {
      await client.query(
        "INSERT INTO pq_succession_fixture.approvals (scope, approval_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING",
        [id, checkpoint.consumedApprovals],
      );
      if (await readAtCheckpoint(client, checkpoint)) {
        await onApplied?.();
        await client.query("COMMIT");
        return true;
      }
    }
    await client.query("ROLLBACK");
    return false;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

/** CAS and approval consumption share a transaction; the witness must match the starting state. */
export async function advance(
  client: Client, wire: Uint8Array, checkpoint: Checkpoint, governanceKeys: Pair<string>, now: number,
  onApplied?: () => Promise<void>,
): Promise<boolean> {
  if (!validCheckpoint(checkpoint)) return false;
  const previous = checkpoint.pin;
  const result = verifyHybridSuccessionChain(wire, previous, governanceKeys, now);
  if (!result) return false;
  await client.query("BEGIN");
  try {
    const updated = await client.query(
      `UPDATE pq_succession_fixture.pins SET pin = $3::jsonb WHERE scope = $1 AND pin = $2::jsonb
       AND ARRAY(SELECT approval_id FROM pq_succession_fixture.approvals WHERE scope = $1 ORDER BY approval_id COLLATE "C") = $4::text[]`,
      [scope(previous), JSON.stringify(previous), JSON.stringify(result.pin), [...checkpoint.consumedApprovals].sort()],
    );
    if (updated.rowCount !== 1) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(
      "INSERT INTO pq_succession_fixture.approvals (scope, approval_id) SELECT $1, unnest($2::text[])",
      [scope(previous), result.approvalIds],
    );
    await onApplied?.();
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return false;
    throw error;
  }
}
