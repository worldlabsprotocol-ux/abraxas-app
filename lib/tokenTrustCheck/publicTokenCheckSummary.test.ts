import { describe, expect, it } from "vitest";
import { buildTokenAssessment } from "@/lib/tokenTrustCheck/assessment";
import type { SolanaMintObservation } from "@/lib/tokenTrustCheck/solanaMint";
import type { TokenEvidenceSnapshot } from "@/lib/tokenTrustCheck/tokenTrustPolicy";
import {
  publicTokenCheckEvidencePoints,
  shortenEvidenceDigest,
} from "./publicTokenCheckSummary";

const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const observedAt = "2026-12-03T12:00:00.000Z";
const snapshot: TokenEvidenceSnapshot & { coingecko_contract_address: string } = {
  solana_mint: mint,
  network: "mainnet",
  coingecko_id: "usd-coin",
  coingecko_contract_address: mint,
  token_name: "USDC",
  token_symbol: "usdc",
  current_price_usd: 1,
  price_retrieved_at: observedAt,
  market_cap_usd: 100,
  trading_volume_24h_usd: 50,
  liquidity_available: false,
  data_freshness_minutes: 0,
  observation_timestamp: observedAt,
  source: "coingecko",
  retrieval_error: null,
};
const onchain: SolanaMintObservation = {
  source: "solana_rpc",
  network: "mainnet",
  commitment: "finalized",
  address: mint,
  slot: 100,
  program: "SPL Token",
  owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  decimals: 6,
  supply_base_units: "1000000",
  mint_authority: null,
  freeze_authority: null,
  extensions: [],
  genesis_hash: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  observed_at: observedAt,
};

describe("publicTokenCheckSummary", () => {
  it("shortens evidence digests for display", () => {
    const digest = "a".repeat(64);
    expect(shortenEvidenceDigest(digest)).toBe(`${"a".repeat(12)}…${"a".repeat(8)}`);
  });

  it("prefers policy findings then observation metadata", () => {
    const assessment = buildTokenAssessment(snapshot, onchain);
    const points = publicTokenCheckEvidencePoints(assessment, 3);
    expect(points.length).toBeLessThanOrEqual(3);
    expect(points.length).toBeGreaterThan(0);
    expect(points.every((point) => point.trim().length > 0)).toBeTruthy();
  });
});