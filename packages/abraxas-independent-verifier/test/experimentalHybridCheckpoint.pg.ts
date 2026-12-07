import assert from "node:assert/strict";
import type { Client } from "pg";
import { verifyHybridCheckpoint, type ContinuityState } from "../src/experimentalHybridCheckpoint";
import type { Pair } from "../src/experimentalHybrid";
import { encode } from "./experimentalHybrid";
import { checkpointFixture } from "./experimentalHybridCheckpoint";
import { successionFixture, transition } from "./experimentalHybridSuccession";
import { advance, fixtureClient, installCheckpoint, readAtCheckpoint } from "./experimentalHybridSuccessionStore";

async function persist(
  client: Client, wire: Uint8Array, floor: ContinuityState, governance: Pair<string>, now: number,
): Promise<boolean> {
  const checkpoint = verifyHybridCheckpoint(wire, floor, governance, now);
  if (!checkpoint) return false;
  return checkpoint.transition
    ? advance(client, checkpoint.transition, floor, governance, now)
    : installCheckpoint(client, checkpoint.state);
}

async function readMatchingCheckpoint(
  client: Client, wire: Uint8Array | null, floor: ContinuityState, governance: Pair<string>, now: number,
) {
  const state = wire && verifyHybridCheckpoint(wire, floor, governance, now);
  return state ? readAtCheckpoint(client, state.state) : null;
}

export async function exerciseHybridCheckpointPostgres(url: string) {
  const a = fixtureClient(url), b = fixtureClient(url), restarted = fixtureClient(url);
  const f = successionFixture({ issuer: "fixture-issuer", environment: "sandbox", tenant: "checkpoint-tenant", audience: "app", policy: "policy" });
  const { governanceKeys: keys, now } = f;
  const floor = { pin: f.previous.pin, consumedApprovals: [] };
  const old = encode(checkpointFixture(f, floor, f.previous, null, []));
  const left = encode(checkpointFixture(f, floor, f.next, [f.first], ["approval-8"]));
  const right = encode(checkpointFixture(f, floor, f.rival, [f.conflicting], ["approval-rival"]));
  try {
    await Promise.all([a.connect(), b.connect()]);
    assert.equal(await readMatchingCheckpoint(a, null, floor, keys, now), null);
    assert.equal(await persist(a, old, floor, keys, now), true);
    const results = await Promise.all([persist(a, left, floor, keys, now), persist(b, right, floor, keys, now)]);
    assert.deepEqual(results.toSorted(), [false, true]);
    const winner = results[0] ? f.next : f.rival;
    const loser = results[0] ? f.rival : f.next;
    const losingFirst = results[0] ? f.conflicting : f.first;
    const fork = transition(loser, f.later, f.governance, "later-fork", 300);
    const forkLedger = [losingFirst.body.approvalId, "later-fork"].sort();
    const higherFork = encode(checkpointFixture(f, floor, f.later, [losingFirst, fork], forkLedger));
    assert.equal(await persist(a, higherFork, floor, keys, now), false);
    const ledger = results[0] ? ["approval-8"] : ["approval-rival"];
    const current = { pin: winner.pin, consumedApprovals: ledger };
    const recoveryTime = 2100;
    const recovery = encode(checkpointFixture(f, current, winner, null, ledger, recoveryTime));
    assert.equal(await readMatchingCheckpoint(a, results[0] ? right : left, floor, keys, now), null);
    await restarted.connect();
    assert.deepEqual(await readMatchingCheckpoint(restarted, recovery, current, keys, recoveryTime), current.pin);
    assert.equal(await persist(restarted, old, current, keys, now), false);

    // Restore a stale snapshot in this isolated scope. The external witness stays current.
    await restarted.query("DELETE FROM pq_succession_fixture.approvals WHERE scope IN (SELECT scope FROM pq_succession_fixture.pins WHERE pin->'context'->>'tenant' = 'checkpoint-tenant')");
    await restarted.query("UPDATE pq_succession_fixture.pins SET pin = $1::jsonb WHERE pin->'context'->>'tenant' = 'checkpoint-tenant'", [JSON.stringify(floor.pin)]);
    assert.equal(await readMatchingCheckpoint(restarted, old, current, keys, now), null);
    assert.equal(await readMatchingCheckpoint(restarted, recovery, current, keys, recoveryTime), null);
    assert.equal(await persist(restarted, recovery, floor, keys, recoveryTime), false);
    assert.equal(await persist(restarted, recovery, current, keys, recoveryTime), true);
    assert.deepEqual(await readMatchingCheckpoint(restarted, recovery, current, keys, recoveryTime), current.pin);
    assert.equal(await readMatchingCheckpoint(restarted, recovery, current, keys, recoveryTime + 100), null);
    console.log("PostgreSQL checkpoints: one conflict winner, durable high-water mark, stale restore blocked, authenticated recovery passed");
  } finally {
    await Promise.allSettled([a.end(), b.end(), restarted.end()]);
  }
}
