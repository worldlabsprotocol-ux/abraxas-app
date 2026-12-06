import { performance } from "node:perf_hooks";
import { strict as assert } from "node:assert";
import { encode, hybridFixture } from "./experimentalHybrid";
import { MAX_HYBRID_BUNDLE_BYTES, verifyExperimentalHybridBundle as verify } from "../src/experimentalHybrid";

const { bundle, pin, options } = hybridFixture();
const wire = encode(bundle);
const oversized = new Uint8Array(MAX_HYBRID_BUNDLE_BYTES + 1);
function measure(input: Uint8Array, expected: string) {
  global.gc?.();
  const startMemory = process.memoryUsage();
  const times: number[] = [];
  let peakHeap = startMemory.heapUsed;
  let peakRss = startMemory.rss;
  for (let i = 0; i < 1000; i++) {
    const start = performance.now();
    assert.equal(verify(input, pin, options).outcome, expected);
    times.push(performance.now() - start);
    const memory = process.memoryUsage();
    peakHeap = Math.max(peakHeap, memory.heapUsed);
    peakRss = Math.max(peakRss, memory.rss);
  }
  const firstMs = times[0];
  times.sort((a,b) => a-b);
  return { firstMs, medianMs: times[500], p95Ms: times[950],
    sampledHeapIncreaseBytes: peakHeap - startMemory.heapUsed,
    sampledRssIncreaseBytes: peakRss - startMemory.rss };
}
console.log(JSON.stringify({ runtime: process.version, bytes: wire.byteLength,
  verification: measure(wire, "verified"), oversizedRejection: measure(oversized, "invalid") }, null, 2));
