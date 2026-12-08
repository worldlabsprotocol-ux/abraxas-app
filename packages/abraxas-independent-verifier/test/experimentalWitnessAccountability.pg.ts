import assert from "node:assert/strict";
import type { Client } from "pg";
import { verifyCommittedWitnessObservation, verifyWitnessConflict } from "../src/experimentalWitnessAccountability";
import { checkpointWireDigest } from "../src/experimentalCheckpointDistribution";
import type { Pin } from "../src/experimentalHybrid";
import { encode } from "./experimentalHybrid";
import { accountabilityFixture } from "./experimentalWitnessAccountability";
import { advance, fixtureClient, installCheckpoint, readAtCheckpoint } from "./experimentalHybridSuccessionStore";

type Delivery = Parameters<typeof verifyCommittedWitnessObservation>[0];
type Head = { sequence: number; digest: string | null };

async function retain(client: Client, artifact: Delivery, retained: Head): Promise<boolean> {
  const result = verifyCommittedWitnessObservation(artifact);
  if (!result) return false;
  const b = result.observation;
  await client.query("BEGIN");
  try {
    const { rows: [head] } = await client.query<Head>(
      "SELECT sequence, digest FROM pq_succession_fixture.accountability_head WHERE singleton FOR UPDATE",
    );
    if (head?.sequence !== retained.sequence || head.digest !== retained.digest || b.sequence <= head.sequence) {
      await client.query("ROLLBACK");
      return false;
    }
    const source = await client.query(
      `SELECT 1 FROM pq_succession_fixture.accountability_commits c
       JOIN pq_succession_fixture.pins p ON p.pin = c.pin
       WHERE c.revision = $1 AND c.checkpoint_digest = $2 AND c.state = $3
       AND c.revision = (SELECT max(revision) FROM pq_succession_fixture.accountability_commits) FOR SHARE OF c, p`,
      [result.committedRevision, b.checkpointDigest, b.state],
    );
    if (source.rowCount !== 1) {
      await client.query("ROLLBACK");
      return false;
    }
    const recorded = await client.query(
      `INSERT INTO pq_succession_fixture.accountability_observations (sequence, nonce, observation, checkpoint, commit_evidence, epoch, policy_digest, state)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8 WHERE $8 <> 'active' OR NOT EXISTS (
         SELECT 1 FROM pq_succession_fixture.accountability_observations
         WHERE epoch = $6 AND policy_digest = $7 AND state = 'revoked'
       ) ON CONFLICT DO NOTHING`,
      [b.sequence, b.nonce, artifact.observation, artifact.delivery.checkpoint, artifact.commitEvidence, b.epoch, b.policyDigest, b.state],
    );
    if (recorded.rowCount !== 1) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query("UPDATE pq_succession_fixture.accountability_head SET sequence = $1, digest = $2 WHERE singleton",
      [b.sequence, checkpointWireDigest(artifact.observation)]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function exerciseWitnessAccountabilityPostgres(url: string) {
  const a = fixtureClient(url), b = fixtureClient(url), restarted = fixtureClient(url);
  const f = accountabilityFixture();
  try {
    await Promise.all([a.connect(), b.connect()]);
    await a.query(`
      CREATE TABLE pq_succession_fixture.accountability_counter (singleton boolean PRIMARY KEY CHECK (singleton), sequence integer NOT NULL);
      INSERT INTO pq_succession_fixture.accountability_counter VALUES (true, 0);
      CREATE TABLE pq_succession_fixture.accountability_head (singleton boolean PRIMARY KEY CHECK (singleton), sequence integer NOT NULL, digest text);
      INSERT INTO pq_succession_fixture.accountability_head VALUES (true, 0, NULL);
      CREATE TABLE pq_succession_fixture.accountability_commits (revision integer PRIMARY KEY, pin jsonb NOT NULL, checkpoint_digest text NOT NULL, state text NOT NULL);
      CREATE TABLE pq_succession_fixture.accountability_observations (
        sequence integer PRIMARY KEY, nonce text UNIQUE NOT NULL, observation bytea NOT NULL, checkpoint bytea NOT NULL, commit_evidence bytea NOT NULL,
        epoch integer NOT NULL, policy_digest text NOT NULL, state text NOT NULL CHECK (state IN ('active', 'revoked'))
      );
    `);
    const allocate = async (client: Client) => (await client.query<{ sequence: number }>(
      "UPDATE pq_succession_fixture.accountability_counter SET sequence = sequence + 1 WHERE singleton RETURNING sequence",
    )).rows[0].sequence;
    const seq = (await Promise.all([allocate(a), allocate(b)])).toSorted();
    assert.deepEqual(seq, [1, 2]);
    const checkpoint = f.build(1, "active").delivery.checkpoint;
    const digest = checkpointWireDigest(checkpoint);
    assert.equal(await installCheckpoint(a, f.floor), true);
    assert.equal(await advance(a, encode([f.f.first]), f.floor, f.f.governanceKeys, f.f.now, async () => {
      await a.query("INSERT INTO pq_succession_fixture.accountability_commits VALUES ($1, $2, $3, $4)",
        [9, JSON.stringify(f.f.next.pin), digest, "active"]);
    }), true);
    assert.deepEqual(await readAtCheckpoint(a, { pin: f.f.next.pin, consumedApprovals: ["approval-8"] }), f.f.next.pin);
    const source = await b.query<{ pin: Pin; checkpointDigest: string; state: "active"; revision: number }>(
      `SELECT c.pin, c.checkpoint_digest AS "checkpointDigest", c.state, c.revision
       FROM pq_succession_fixture.accountability_commits c JOIN pq_succession_fixture.pins p ON p.pin = c.pin`,
    );
    assert.equal(source.rowCount, 1);
    const observed = f.build(2, "active", source.rows[0], false, checkpoint);
    const prior = f.build(1, "active", source.rows[0], false, checkpoint);
    const genesis = { sequence: 0, digest: null };
    assert.equal(await retain(a, observed, genesis), true);
    const retained = { sequence: 2, digest: checkpointWireDigest(observed.observation) };
    assert.equal(await retain(b, observed, retained), false);
    assert.equal(await retain(b, prior, retained), false);
    const fork = f.build(2, "active", undefined, true);
    assert.equal(verifyWitnessConflict(observed.observation, fork.observation, f.witnessPin), "sequence_equivocation");
    assert.equal(await retain(b, fork, retained), false);

    const staleObservation = f.build(await allocate(a), "active", source.rows[0], false, checkpoint);
    await a.query("INSERT INTO pq_succession_fixture.accountability_commits VALUES ($1, $2, $3, $4)",
      [10, JSON.stringify(f.f.next.pin), digest, "revoked"]);
    assert.equal(await retain(b, staleObservation, retained), false);

    await restarted.connect();
    const retainedWire = await restarted.query<{ observation: Buffer; checkpoint: Buffer; commit_evidence: Buffer }>(
      "SELECT observation, checkpoint, commit_evidence FROM pq_succession_fixture.accountability_observations WHERE sequence = 2",
    );
    assert.deepEqual(retainedWire.rows[0]?.observation, observed.observation);
    assert.deepEqual(retainedWire.rows[0]?.checkpoint, observed.delivery.checkpoint);
    assert.deepEqual(retainedWire.rows[0]?.commit_evidence, observed.commitEvidence);

    const revokedSequence = await allocate(a);
    const revoked = f.build(revokedSequence, "revoked", { ...source.rows[0], state: "revoked", revision: 10 }, false, checkpoint);
    assert.equal(await retain(b, revoked, retained), true);
    const revokedHead = { sequence: revokedSequence,
      digest: checkpointWireDigest(revoked.observation) };
    await a.query("INSERT INTO pq_succession_fixture.accountability_commits VALUES ($1, $2, $3, $4)",
      [11, JSON.stringify(f.f.next.pin), digest, "active"]);
    const regression = f.build(await allocate(a), "active", { ...source.rows[0], revision: 11 }, false, checkpoint);
    assert.equal(verifyWitnessConflict(revoked.observation, regression.observation, f.witnessPin), "revocation_regression");
    assert.equal(await retain(restarted, regression, revokedHead), false);

    // Restore the local observation tables. The verifier still holds the independent high-water mark and evidence.
    await restarted.query("DELETE FROM pq_succession_fixture.accountability_observations");
    await restarted.query("UPDATE pq_succession_fixture.accountability_head SET sequence = 0, digest = NULL WHERE singleton");
    assert.equal(await retain(restarted, observed, revokedHead), false);
    assert.equal(verifyWitnessConflict(retainedWire.rows[0].observation, fork.observation, f.witnessPin), "sequence_equivocation");
    console.log("PostgreSQL accountability: concurrent allocation, committed-state binding, restart, sticky revocation, rollback and portable conflict passed");
  } finally {
    await Promise.allSettled([a.end(), b.end(), restarted.end()]);
  }
}
