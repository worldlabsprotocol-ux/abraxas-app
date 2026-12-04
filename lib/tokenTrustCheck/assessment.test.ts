import { expect, it } from "vitest";
import { buildTokenAssessment } from "./assessment";
import { verifyTokenEvidenceCommitment } from "./canonicalEvidence";
import type { SolanaMintObservation } from "./solanaMint";
import type { TokenEvidenceSnapshot } from "./tokenTrustPolicy";

const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const observedAt = "2026-12-03T12:00:00.000Z";
const snapshot: TokenEvidenceSnapshot = {
  solana_mint: mint,
  network: "mainnet",
  coingecko_id: "usd-coin",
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
};

// Compatibility vectors from standalone commit 8a2ef636.
it.each([
  [1, 0, "sufficient_evidence", "8ebda0f25728fa2e3cb4acd0080ca9f3670b8127cef5aea9fb9da93f24ee0ad7"],
  [null, null, "inconclusive", "d6dfa6a6f7dfe0fd00ea614b1bcafb1a54245f89dc255823bea52b4996dd9e0b"],
] as const)("preserves standalone v1 decision and digest for price %s", (price, freshness, decision, digest) => {
  const response = buildTokenAssessment({
    ...snapshot,
    current_price_usd: price,
    data_freshness_minutes: freshness,
  }, onchain);
  expect(response.assessment).toMatchObject({ decision, policy_version: "token-trust-policy-v1" });
  expect(response.evidence.digest).toBe(digest);
  expect(response.verification_options.receipt_issuance_status).toBe("blocked");

  const { evidence_commitment, evidence_manifest } = response.portable_evidence;
  expect(evidence_manifest[0]).toMatchObject({ token_mint: mint, onchain });
  expect(verifyTokenEvidenceCommitment({ commitment: evidence_commitment, manifest: evidence_manifest }))
    .toEqual({ ok: true });
  expect(verifyTokenEvidenceCommitment({
    commitment: evidence_commitment,
    manifest: [{ ...evidence_manifest[0], onchain: { ...onchain, slot: onchain.slot + 1 } }],
  })).toEqual({ ok: false, reason: "evidence_commitment_digest_mismatch" });
});

it("rejects observations for different token identities", () => {
  expect(() => buildTokenAssessment(snapshot, {
    ...onchain,
    address: "So11111111111111111111111111111111111111112",
  })).toThrow("Token assessment observations do not match");
});
