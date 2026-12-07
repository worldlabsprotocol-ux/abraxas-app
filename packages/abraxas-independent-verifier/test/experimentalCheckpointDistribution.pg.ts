import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Client } from "pg";
import { verifyDistributedCheckpoint } from "../src/experimentalCheckpointDistribution";
import { encode } from "./experimentalHybrid";
import { checkpointFixture } from "./experimentalHybridCheckpoint";
import { freshnessFixture, freshnessPolicy, freshnessRequest } from "./experimentalCheckpointDistribution";
import { successionFixture, transition } from "./experimentalHybridSuccession";
import { advance, fixtureClient, installCheckpoint, readAtCheckpoint } from "./experimentalHybridSuccessionStore";

type Delivery = Parameters<typeof verifyDistributedCheckpoint>[0];
class WitnessRevocationRecorded extends Error {}

/** Fixture only, no application effect. Pin, ledger and retained delivery commit together. */
async function retain(client: Client, delivery: Delivery, interrupt = false): Promise<boolean> {
  const result = verifyDistributedCheckpoint(delivery);
  if (result.outcome !== "authenticated_checkpoint" || result.freshness === "indeterminate") return false;
  const pinId = createHash("sha256").update(encode(result.checkpoint.state.pin)).digest("hex");
  // The upsert serializes active retention and revocation for this exact scoped pin.
  const recordObservation = async (revoked: boolean) => {
    const { rows: [row] } = await client.query<{ revoked: boolean }>(
      `INSERT INTO pq_succession_fixture.witness_state AS prior (pin_id, revoked) VALUES ($1, $2)
       ON CONFLICT (pin_id) DO UPDATE SET revoked = prior.revoked OR EXCLUDED.revoked
       RETURNING revoked`, [pinId, revoked],
    );
    return row.revoked;
  };
  if (result.freshness === "revoked") {
    await recordObservation(true);
    return false;
  }
  const record = async () => {
    if (await recordObservation(false)) throw new WitnessRevocationRecorded();
    await client.query(
      "INSERT INTO pq_succession_fixture.deliveries (nonce, checkpoint, attestation) VALUES ($1, $2, $3)",
      [delivery.request.nonce, Buffer.from(delivery.checkpoint), Buffer.from(delivery.attestation!)],
    );
    if (interrupt) throw Error("interrupted fixture write");
  };
  try {
    return result.checkpoint.transition
      ? await advance(client, result.checkpoint.transition, delivery.floor, delivery.governanceKeys, delivery.now, record)
      : await installCheckpoint(client, result.checkpoint.state, record);
  } catch (error) {
    if (error instanceof WitnessRevocationRecorded) return false;
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") return false;
    throw error;
  }
}

export async function exerciseCheckpointDistributionPostgres(url: string) {
  const a = fixtureClient(url), b = fixtureClient(url), restarted = fixtureClient(url);
  const f = successionFixture({ issuer: "fixture-issuer", environment: "sandbox", tenant: "distribution-fixture", audience: "app", policy: "policy" });
  const floor = { pin: f.previous.pin, consumedApprovals: [] };
  const deliver = (checkpoint: Uint8Array, from: Delivery["floor"] = floor, now = f.now, state: "active" | "revoked" = "active"): Delivery => {
    const request = freshnessRequest(now);
    return { checkpoint, attestation: encode(freshnessFixture(checkpoint, request, { state })),
      request, floor: from, governanceKeys: f.governanceKeys, policy: freshnessPolicy, now };
  };
  try {
    await Promise.all([a.connect(), b.connect()]);
    await a.query("CREATE TABLE pq_succession_fixture.deliveries (nonce text PRIMARY KEY, checkpoint bytea NOT NULL, attestation bytea NOT NULL)");
    await a.query("CREATE TABLE pq_succession_fixture.witness_state (pin_id text PRIMARY KEY, revoked boolean NOT NULL)");
    const initial = deliver(encode(checkpointFixture(f, floor, f.previous, null, [])));
    assert.equal(await retain(a, { ...initial, attestation: null }), false);
    assert.equal(await retain(a, initial), true);
    assert.equal(await retain(a, initial), false);
    const left = deliver(encode(checkpointFixture(f, floor, f.next, [f.first], ["approval-8"])));
    const right = deliver(encode(checkpointFixture(f, floor, f.rival, [f.conflicting], ["approval-rival"])));
    await assert.rejects(retain(a, left, true), /interrupted fixture write/);
    assert.deepEqual(await readAtCheckpoint(a, floor), floor.pin);
    assert.equal((await a.query("SELECT 1 FROM pq_succession_fixture.deliveries WHERE nonce = $1", [left.request.nonce])).rowCount, 0);
    const race = await Promise.all([retain(a, left), retain(b, right)]);
    assert.deepEqual(race.toSorted(), [false, true]);

    const winner = race[0] ? f.next : f.rival;
    const winningDelivery = race[0] ? left : right;
    const loser = race[0] ? f.rival : f.next;
    const losingStep = race[0] ? f.conflicting : f.first;
    const winningApprovals = race[0] ? ["approval-8"] : ["approval-rival"];
    const accepted = { pin: winner.pin, consumedApprovals: winningApprovals };
    const fork = transition(loser, f.later, f.governance, "fork-9", 300);
    const forkIds = [losingStep.body.approvalId, "fork-9"].sort();
    const higherFork = deliver(encode(checkpointFixture(f, floor, f.later, [losingStep, fork], forkIds)));
    assert.equal(await retain(b, higherFork), false);

    await restarted.connect();
    assert.deepEqual(await readAtCheckpoint(restarted, accepted), accepted.pin);
    const durable = await restarted.query<{ checkpoint: Buffer; attestation: Buffer }>(
      "SELECT checkpoint, attestation FROM pq_succession_fixture.deliveries WHERE nonce = $1", [winningDelivery.request.nonce],
    );
    assert.deepEqual(durable.rows[0]?.checkpoint, winningDelivery.checkpoint);
    assert.deepEqual(durable.rows[0]?.attestation, winningDelivery.attestation);
    assert.equal(await retain(restarted, initial), false);

    // Restore only this scope's prior state. The independently held floor remains outside this database.
    await restarted.query("DELETE FROM pq_succession_fixture.approvals WHERE scope IN (SELECT scope FROM pq_succession_fixture.pins WHERE pin->'context'->>'tenant' = 'distribution-fixture')");
    await restarted.query("UPDATE pq_succession_fixture.pins SET pin = $1::jsonb WHERE pin->'context'->>'tenant' = 'distribution-fixture'", [JSON.stringify(floor.pin)]);
    assert.equal(await readAtCheckpoint(restarted, accepted), null);
    const recovery = encode(checkpointFixture(f, accepted, winner, null, winningApprovals, 2100));

    assert.equal(await retain(restarted, { ...deliver(recovery, accepted, 2100), attestation: null }), false);
    assert.equal(await retain(restarted, deliver(recovery, floor, 2100)), false);
    assert.equal(await retain(restarted, deliver(recovery, accepted, 2100)), true);
    assert.deepEqual(await readAtCheckpoint(restarted, accepted), accepted.pin);
    // A previously issued, still-fresh active observation with an unused challenge loses after revocation.
    const olderActive = deliver(recovery, accepted, 2100);
    assert.equal(await retain(a, deliver(recovery, accepted, 2101, "revoked")), false);
    assert.equal(await retain(restarted, { ...olderActive, now: 2102 }), false);
    assert.equal(await retain(b, deliver(recovery, accepted, 2102)), false);
    assert.equal((await b.query("SELECT 1 FROM pq_succession_fixture.deliveries WHERE nonce = $1", [olderActive.request.nonce])).rowCount, 0);
    console.log("PostgreSQL distribution: race, higher fork, replay, interrupted writes, authenticated restore and sticky revocation passed");
  } finally {
    await Promise.allSettled([a.end(), b.end(), restarted.end()]);
  }
}
