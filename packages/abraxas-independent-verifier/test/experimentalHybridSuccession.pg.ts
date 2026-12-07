import assert from "node:assert/strict";
import { exerciseWitnessAccountabilityPostgres } from "./experimentalWitnessAccountability.pg";
import { exerciseCheckpointDistributionPostgres } from "./experimentalCheckpointDistribution.pg";
import { exerciseHybridCheckpointPostgres } from "./experimentalHybridCheckpoint.pg";
import { encode } from "./experimentalHybrid";
import { successionFixture, transition } from "./experimentalHybridSuccession";
import { advance, fixtureClient, installCheckpoint, readAtCheckpoint, schema } from "./experimentalHybridSuccessionStore";

async function main() {
  const url = process.env.PQ_SUCCESSION_TEST_DATABASE_URL ?? "";
  const primary = fixtureClient(url), concurrent = fixtureClient(url), observer = fixtureClient(url);
  const f = successionFixture();
  const initial = { pin: f.previous.pin, consumedApprovals: [] };
  try {
    await Promise.all([primary.connect(), concurrent.connect(), observer.connect()]);
    await primary.query(schema);
    assert.equal(await readAtCheckpoint(observer, initial), null);
    assert.equal(await installCheckpoint(primary, initial), true);
    const results = await Promise.all([
      advance(primary, encode([f.first]), initial, f.governanceKeys, f.now),
      advance(concurrent, encode([f.conflicting]), initial, f.governanceKeys, f.now),
    ]);
    assert.deepEqual(results.toSorted(), [false, true]);
    const winner = results[0] ? f.next : f.rival;
    const loser = results[0] ? f.rival : f.next;
    const used = results[0] ? "approval-8" : "approval-rival";
    const current = { pin: winner.pin, consumedApprovals: [used] };
    const latest = { pin: f.later.pin, consumedApprovals: [used, "approval-9"] };
    assert.equal(await readAtCheckpoint(observer, current), winner.pin);
    assert.equal(await readAtCheckpoint(observer, { ...current, pin: loser.pin }), null);
    assert.equal(await installCheckpoint(observer, { ...current, pin: loser.pin }), false);
    assert.equal(await installCheckpoint(observer, initial), false);

    assert.equal((await observer.query("SELECT approval_id FROM pq_succession_fixture.approvals")).rows[0].approval_id, used);

    const repeated = transition(winner, f.later, f.governance, used, 300);
    assert.equal(await advance(primary, encode([repeated]), current, f.governanceKeys, f.now), false);
    assert.equal(await readAtCheckpoint(observer, current), winner.pin);
    const abandoned = fixtureClient(url);
    await abandoned.connect();
    try {
      await abandoned.query("BEGIN");
      await abandoned.query("UPDATE pq_succession_fixture.pins SET pin = $1::jsonb", [JSON.stringify(f.later.pin)]);
      await abandoned.query("INSERT INTO pq_succession_fixture.approvals SELECT scope, 'crash-fixture' FROM pq_succession_fixture.pins");
    } finally { await abandoned.end(); }
    assert.equal(await readAtCheckpoint(observer, current), winner.pin);

    const valid = transition(winner, f.later, f.governance, "approval-9", 300);
    assert.equal(await advance(primary, encode([valid]), current, f.governanceKeys, f.now), true);
    const restarted = fixtureClient(url);
    await restarted.connect();
    try {
      assert.equal(await readAtCheckpoint(restarted, latest), f.later.pin);
      assert.equal(await advance(restarted, encode([f.first]), initial, f.governanceKeys, f.now), false);

      // Simulate an out-of-band snapshot restore. The independently held checkpoint did not roll back.
      await restarted.query("UPDATE pq_succession_fixture.pins SET pin = $1::jsonb", [JSON.stringify(f.previous.pin)]);
      await restarted.query("DELETE FROM pq_succession_fixture.approvals");
      assert.equal(await readAtCheckpoint(restarted, latest), null);
      assert.equal(await installCheckpoint(restarted, latest), true);
      assert.equal(await readAtCheckpoint(restarted, latest), f.later.pin);
      await restarted.query("DELETE FROM pq_succession_fixture.pins");
      await restarted.query("DELETE FROM pq_succession_fixture.approvals");
      assert.equal(await readAtCheckpoint(restarted, latest), null);
      assert.equal(await installCheckpoint(restarted, latest), true);
      assert.equal(await readAtCheckpoint(restarted, latest), f.later.pin);
    } finally { await restarted.end(); }
    await exerciseHybridCheckpointPostgres(url);
    await exerciseCheckpointDistributionPostgres(url);
    await exerciseWitnessAccountabilityPostgres(url);
    console.log("PostgreSQL succession: one concurrent winner, approval replay rollback, reconnect and trusted recovery passed");
  } finally {
    await Promise.allSettled([primary.end(), concurrent.end(), observer.end()]);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.stack : "Succession integration failed");
  process.exitCode = 1;
});
