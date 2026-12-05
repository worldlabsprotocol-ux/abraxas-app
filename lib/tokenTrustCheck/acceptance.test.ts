import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCoinGeckoByMint, normalizeCoinGeckoData, resolveCoinGeckoApiConfig, resolveTokenEvidence } from "@/lib/tokenTrustCheck/coingeckoIntegration";
import { isValidSolanaMint } from "./mintAddress";
import { evaluateTokenTrust } from "@/lib/tokenTrustCheck/tokenTrustPolicy";
import { buildTokenEvidenceCommitment, buildTokenEvidenceEntry, exportPortableEvidence, verifyTokenEvidenceCommitment } from "@/lib/tokenTrustCheck/canonicalEvidence";

const WSOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const coin = (mint = WSOL_MINT) => ({ id: "wrapped-solana", symbol: "wsol", name: "Wrapped SOL", platforms: { solana: mint }, market_data: { current_price: { usd: 150 }, market_cap: { usd: 1_000_000 }, total_volume: { usd: 100_000 }, last_updated: new Date().toISOString() } });

afterEach(() => { vi.unstubAllGlobals(); });

describe("CoinGecko boundary", () => {
  it("validates decoded 32-byte Solana public keys", () => {
    expect(isValidSolanaMint(WSOL_MINT)).toBe(true);
    expect(isValidSolanaMint(USDC_MINT)).toBe(true);
    expect(isValidSolanaMint("11111111111111111111111111111111")).toBe(true);
    expect(isValidSolanaMint("111111111111111111111111111111111")).toBe(false);
  });

  it("uses the correct host and header for Pro and Demo plans", () => {
    expect(resolveCoinGeckoApiConfig({ COINGECKO_API_PLAN: "pro", COINGECKO_API_KEY: "secret" })).toEqual({ baseUrl: "https://pro-api.coingecko.com/api/v3", headers: { "x-cg-pro-api-key": "secret" } });
    expect(resolveCoinGeckoApiConfig({ COINGECKO_API_PLAN: "demo", COINGECKO_API_KEY: "secret" })).toEqual({ baseUrl: "https://api.coingecko.com/api/v3", headers: { "x-cg-demo-api-key": "secret" } });
  });

  it("looks up the requested mint through the Solana contract endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(coin()), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchCoinGeckoByMint(WSOL_MINT)).resolves.toMatchObject({ id: "wrapped-solana" });
    expect(fetchMock.mock.calls[0][0]).toContain(`/coins/solana/contract/${WSOL_MINT}`);
  });

  it("fails closed when CoinGecko does not bind the response to the requested mint", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(coin(USDC_MINT)), { status: 200 })));
    await expect(fetchCoinGeckoByMint(WSOL_MINT)).rejects.toThrow(/did not bind/);
  });

  it("does not turn an unsupported token into a verified identity", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 404 })));
    const evidence = await resolveTokenEvidence(USDC_MINT);
    expect(evidence.coingecko_id).toBeNull();
    expect(evaluateTokenTrust(evidence).decision).toBe("unavailable");
  });

  it.each([
    { ...coin(), name: undefined },
    { ...coin(), market_data: { current_price: { usd: "1" } } },
  ])("rejects malformed provider observations before assessment", async (data) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data)));
    const evidence = await resolveTokenEvidence(WSOL_MINT);
    expect(evidence.retrieval_failure).toBe("upstream");
    expect(evidence.coingecko_id).toBeNull();
  });

  it("reports API failures as unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("rate limited", { status: 429 })));
    const evidence = await resolveTokenEvidence(WSOL_MINT);
    expect(evidence.retrieval_error).toContain("429");
    expect(evaluateTokenTrust(evidence).decision).toBe("unavailable");
  });
});

describe("Deterministic assessment and portable evidence", () => {
  it("produces a stable decision and commitment for the same snapshot", () => {
    const evidence = normalizeCoinGeckoData(WSOL_MINT, coin());
    expect(evaluateTokenTrust(evidence)).toEqual(evaluateTokenTrust(evidence));
    const entry = buildTokenEvidenceEntry(evidence);
    expect(buildTokenEvidenceCommitment([entry]).digest).toBe(buildTokenEvidenceCommitment([entry]).digest);
  });

  it("round-trips portable evidence and rejects changed market data", () => {
    const entry = buildTokenEvidenceEntry(normalizeCoinGeckoData(WSOL_MINT, coin()));
    const portable = exportPortableEvidence(buildTokenEvidenceCommitment([entry]));
    expect(verifyTokenEvidenceCommitment({ commitment: portable.evidence_commitment, manifest: portable.evidence_manifest })).toEqual({ ok: true });
    portable.evidence_manifest[0].price_usd = 999;
    expect(verifyTokenEvidenceCommitment({ commitment: portable.evidence_commitment, manifest: portable.evidence_manifest })).toEqual({ ok: false, reason: "evidence_commitment_digest_mismatch" });
  });
});
