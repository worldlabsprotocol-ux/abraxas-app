import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const reference = "https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1003#issuecomment-1234567890";
const commit = "73063d01c952e54e28cdb6c93ddf0d0b8b356b87";
afterEach(() => vi.unstubAllEnvs());

describe("Proof Continuity upgrade gate", () => {
  it("stays disabled in Production even with copied approval variables", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_ENABLED", "true");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_MAX_LAMPORTS", "2500000000");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVAL_REFERENCE", reference);
    vi.stubEnv("VERCEL_GIT_COMMIT_REF", "codex/devnet-step5-phantom-signing");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", commit);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA", commit);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED", "true");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_APPROVAL_REFERENCE", reference);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED", "true");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE", reference);
    expect((await GET().json()).enabled).toBe(false);
    expect((await GET().json()).batchProbeEnabled).toBe(false);
    expect((await GET().json()).sequentialProbeEnabled).toBe(false);
  });

  it("requires a fresh approval reference and exact cap in Preview", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_GIT_COMMIT_REF", "codex/devnet-step5-phantom-signing");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", commit);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA", commit);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_ENABLED", "true");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_MAX_LAMPORTS", "2500000000");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVAL_REFERENCE",
      "https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1001#issuecomment-7203755892");
    expect((await GET().json()).enabled).toBe(false);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVAL_REFERENCE", reference);
    expect((await GET().json()).enabled).toBe(true);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_MAX_LAMPORTS", "2500000001");
    expect((await GET().json()).enabled).toBe(false);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_MAX_LAMPORTS", "2500000000");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "a".repeat(40));
    expect((await GET().json()).enabled).toBe(false);
  });

  it("keeps batch and sequential probes independent", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_GIT_COMMIT_REF", "codex/devnet-step5-phantom-signing");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", commit);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA", commit);
    
    // Batch probe enabled, sequential disabled
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED", "true");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_APPROVAL_REFERENCE", reference);
    let result = await GET().json();
    expect(result.batchProbeEnabled).toBe(true);
    expect(result.sequentialProbeEnabled).toBe(false);
    expect(result.enabled).toBe(false);
    expect(result.maxLamports).toBe(0);
    
    // Sequential probe enabled, batch disabled
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED", "false");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED", "true");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE", reference);
    result = await GET().json();
    expect(result.batchProbeEnabled).toBe(false);
    expect(result.sequentialProbeEnabled).toBe(true);
    
    // Both can be enabled with separate references
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED", "true");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_APPROVAL_REFERENCE", reference);
    result = await GET().json();
    expect(result.batchProbeEnabled).toBe(true);
    expect(result.sequentialProbeEnabled).toBe(true);
    
    // Invalid reference disables sequential
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE", "invalid");
    result = await GET().json();
    expect(result.sequentialProbeEnabled).toBe(false);
    expect(result.batchProbeEnabled).toBe(true);
  });

  it("requires the commit to match for all gates", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_GIT_COMMIT_REF", "codex/devnet-step5-phantom-signing");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", commit);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA", commit);
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED", "true");
    vi.stubEnv("ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE", reference);
    
    expect((await GET().json()).sequentialProbeEnabled).toBe(true);
    
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "a".repeat(40));
    expect((await GET().json()).sequentialProbeEnabled).toBe(false);
  });
});
