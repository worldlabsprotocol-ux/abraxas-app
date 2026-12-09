/**
 * Unit tests with mocked CoinGecko responses
 * These tests run without hitting the external API, suitable for CI
 */

import { describe, it, expect } from "vitest";
import { evaluateTokenTrust, type TokenEvidenceSnapshot } from "@/lib/tokenTrustCheck/tokenTrustPolicy";
import { buildTokenEvidenceEntry } from "@/lib/tokenTrustCheck/canonicalEvidence";

describe("Policy Evaluation - Unit Tests (Mocked)", () => {
  const createMockEvidence = (overrides: Partial<TokenEvidenceSnapshot>): TokenEvidenceSnapshot => ({
    solana_mint: "EPjFWaJyUhp7EZVVUd7mLu1DcRBr1ouqPHP5LaYv",
    network: "mainnet",
    coingecko_id: "wrapped-solana",
    token_name: "Wrapped SOL",
    token_symbol: "WSOL",
    current_price_usd: 66.0,
    price_retrieved_at: new Date().toISOString(),
    market_cap_usd: 900000000,
    trading_volume_24h_usd: 500000000,
    price_change_24h_pct: 1.5,
    volume_to_market_cap_ratio: 500000000 / 900000000,
    liquidity_available: true,
    data_freshness_minutes: 0,
    observation_timestamp: new Date().toISOString(),
    source: "coingecko",
    retrieval_error: null,
    ...overrides,
  });

  it("should classify sufficient evidence for well-known tokens", () => {
    const evidence = createMockEvidence({});
    const evaluation = evaluateTokenTrust(evidence);

    expect(evaluation.decision).toBe("sufficient_evidence");
    expect(evaluation.evidence_quality).toBe("high");
  });

  it("should classify limited evidence when volume is missing", () => {
    const evidence = createMockEvidence({
      trading_volume_24h_usd: null,
    });
    const evaluation = evaluateTokenTrust(evidence);

    expect(evaluation.decision).toBe("limited_evidence");
    expect(evaluation.evidence_quality).toBe("medium");
  });

  it("should classify unavailable when token identity is missing", () => {
    const evidence = createMockEvidence({
      coingecko_id: null,
    });
    const evaluation = evaluateTokenTrust(evidence);

    expect(evaluation.decision).toBe("unavailable");
    expect(evaluation.evidence_quality).toBe("low");
  });

  it("should classify unavailable when retrieval error occurs", () => {
    const evidence = createMockEvidence({
      retrieval_error: "CoinGecko API error: 429 Too Many Requests",
    });
    const evaluation = evaluateTokenTrust(evidence);

    expect(evaluation.decision).toBe("unavailable");
    expect(evaluation.evidence_quality).toBe("low");
  });

  it("should classify inconclusive when only price is available", () => {
    const evidence = createMockEvidence({
      market_cap_usd: null,
      trading_volume_24h_usd: null,
    });
    const evaluation = evaluateTokenTrust(evidence);

    expect(evaluation.decision).toBe("inconclusive");
    expect(evaluation.evidence_quality).toBe("low");
  });

  it("should detect price staleness (> 60 minutes)", () => {
    const evidence = createMockEvidence({
      data_freshness_minutes: 120, // Stale data
      current_price_usd: 65.0,
      market_cap_usd: 900000000,
      trading_volume_24h_usd: 500000000,
    });
    const evaluation = evaluateTokenTrust(evidence);

    // With stale price, doesn't qualify for sufficient_evidence
    expect(evaluation.decision).not.toBe("sufficient_evidence");
  });

  it("should handle zero volume gracefully", () => {
    const evidence = createMockEvidence({
      trading_volume_24h_usd: 0,
    });
    const evaluation = evaluateTokenTrust(evidence);

    expect(evaluation.decision).toBe("limited_evidence");
  });

  it("should build canonical evidence entry consistently", () => {
    const evidence = createMockEvidence({});

    const entry1 = buildTokenEvidenceEntry(evidence);
    const entry2 = buildTokenEvidenceEntry(evidence);

    expect(entry1).toEqual(entry2);
  });
});
