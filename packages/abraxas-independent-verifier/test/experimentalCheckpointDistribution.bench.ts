import { performance } from "node:perf_hooks";
import { strict as assert } from "node:assert";
import { verifyDistributedCheckpoint } from "../src/experimentalCheckpointDistribution";
import { checkpointFixture } from "./experimentalHybridCheckpoint";
import { encode } from "./experimentalHybrid";
import { freshnessFixture, freshnessPolicy, freshnessRequest } from "./experimentalCheckpointDistribution";
import { successionFixture } from "./experimentalHybridSuccession";

const f = successionFixture();
const floor = { pin: f.previous.pin, consumedApprovals: [] };
const checkpoint = encode(checkpointFixture(f, floor, f.next, [f.first], ["approval-8"]));
const request = freshnessRequest(f.now);
const attestation = encode(freshnessFixture(checkpoint, request));
const input = { checkpoint, attestation, floor, request, governanceKeys: f.governanceKeys, policy: freshnessPolicy, now: f.now };
global.gc?.();
const start = process.memoryUsage();
let heap = start.heapUsed, rss = start.rss;
const samples: number[] = [];
for (let i = 0; i < 500; i++) {
  const began = performance.now();
  const result = verifyDistributedCheckpoint(input);
  samples.push(performance.now() - began);
  assert.equal(result.outcome === "authenticated_checkpoint" && result.freshness, "freshly_attested");
  const memory = process.memoryUsage();
  heap = Math.max(heap, memory.heapUsed);
  rss = Math.max(rss, memory.rss);
}
const first = samples[0];
samples.sort((a, b) => a - b);
console.log(JSON.stringify({ runtime: process.version, checkpointBytes: checkpoint.byteLength,
  freshnessBytes: attestation.byteLength, totalBytes: checkpoint.byteLength + attestation.byteLength,
  firstMs: first, medianMs: samples[250], p95Ms: samples[475],
  sampledHeapIncreaseBytes: heap - start.heapUsed, sampledRssIncreaseBytes: rss - start.rss }, null, 2));
