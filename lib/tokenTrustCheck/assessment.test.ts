import { webcrypto } from "node:crypto";
import { expect, it } from "vitest";
import { appendOnchainConcentrationFindings, buildTokenAssessment } from "./assessment";
import { buildTokenEvidenceCommitment, buildTokenEvidenceEntry, exportPortableEvidence, verifyTokenEvidenceCommitment } from "./canonicalEvidence";
import { COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA, evidenceDigestInput } from "./evidenceDigestInput";
import type { SolanaMintObservation } from "./solanaMint";
import { evaluateTokenTrust, type TokenEvidenceSnapshot } from "./tokenTrustPolicy";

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
  price_change_24h_pct: 0.1,
  volume_to_market_cap_ratio: 0.5,
  liquidity_available: true,
  data_freshness_minutes: 0,
  observation_timestamp: observedAt,
  source: "coingecko",
  retrieval_error: null,
};
const legacyOnchain = {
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
} as const;
const onchain: SolanaMintObservation = {
  ...legacyOnchain,
  extensions: [],
  holder_concentration: {
    source: "solana_rpc",
    accounts_observed: 2,
    largest_account_share: 0.4,
    top10_share_of_supply: 0.7,
  },
  genesis_hash: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  observed_at: observedAt,
};

// V1 vectors from worldlabsprotocol-ux/abraxas-token-trust-check at
// 8a2ef6367a30f529f9769c80bed326bc946ec37d. V2 digests update when complete-entry fields change.
it.each([
  [1, 0, "sufficient_evidence", "8ebda0f25728fa2e3cb4acd0080ca9f3670b8127cef5aea9fb9da93f24ee0ad7", "8629c88f1093f8080542ba3fdc7b7315f697e76aa45311ec76e7a34760aa11f0"],
  [null, null, "inconclusive", "d6dfa6a6f7dfe0fd00ea614b1bcafb1a54245f89dc255823bea52b4996dd9e0b", "1fdbe8374566010ac09c173dd0f8b310f7a960ec592a2a947f31af992e063f31"],
] as const)("preserves the standalone v1 vector and binds the complete v2 assessment for price %s",
  async (price, freshness, decision, legacyDigest, completeDigest) => {
    // V1 digest fields are only mint/network/coingecko/price/mcap/volume/timestamp — keep those stable.
    const input = { ...snapshot, current_price_usd: price, data_freshness_minutes: freshness };
    const legacy = exportPortableEvidence(buildTokenEvidenceCommitment([
      { ...buildTokenEvidenceEntry(input), onchain: { ...legacyOnchain, extensions: [] } },
    ]));
    expect(legacy.schema_version).toBe("1.0.0");
    expect(legacy.evidence_commitment.digest).toBe(legacyDigest);
    expect(verifyTokenEvidenceCommitment({
      commitment: legacy.evidence_commitment, manifest: legacy.evidence_manifest,
    })).toEqual({ ok: true });

    const response = buildTokenAssessment(input, onchain);
    const portable = response.portable_evidence;
    const entry = portable.evidence_manifest[0];
    expect(portable.schema_version).toBe("2.0.0");
    expect(response.assessment).toMatchObject({ decision, policy_version: "token-trust-policy-v1" });
    expect(entry.assessment).toEqual(response.assessment);
    const recomputed = appendOnchainConcentrationFindings(evaluateTokenTrust({
      solana_mint: entry.token_mint,
      network: entry.network,
      source: entry.source,
      coingecko_id: entry.coingecko_id,
      token_name: entry.token_name,
      token_symbol: entry.token_symbol,
      current_price_usd: entry.price_usd,
      price_retrieved_at: entry.price_retrieved_at,
      market_cap_usd: entry.market_cap_usd,
      trading_volume_24h_usd: entry.volume_24h_usd,
      price_change_24h_pct: entry.price_change_24h_pct,
      volume_to_market_cap_ratio: entry.volume_to_market_cap_ratio,
      liquidity_available: entry.liquidity_available,
      data_freshness_minutes: entry.data_freshness_minutes,
      observation_timestamp: entry.observation_timestamp,
      retrieval_error: entry.retrieval_error,
    }), onchain);
    expect(entry.assessment).toMatchObject(recomputed);
    expect(response.verification_options.receipt_issuance_status).toBe("blocked");
    expect(response.evidence.digest).toBe(completeDigest);
    expect(verifyTokenEvidenceCommitment({
      commitment: portable.evidence_commitment, manifest: portable.evidence_manifest,
    })).toEqual({ ok: true });
    const bytes = await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(
      evidenceDigestInput(portable.evidence_manifest, COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA),
    ));
    expect(Buffer.from(bytes).toString("hex")).toBe(completeDigest);
  },
);

const fields = [
  "dependency_type", "source", "token_mint", "network", "coingecko_id",
  "coingecko_contract_address", "observation_timestamp", "price_usd", "market_cap_usd",
  "volume_24h_usd", "token_name", "token_symbol", "price_retrieved_at",
  "price_change_24h_pct", "volume_to_market_cap_ratio", "liquidity_available",
  "data_freshness_minutes", "retrieval_error",
  "onchain.source", "onchain.network", "onchain.commitment", "onchain.address", "onchain.slot",
  "onchain.program", "onchain.owner", "onchain.decimals", "onchain.supply_base_units",
  "onchain.mint_authority", "onchain.freeze_authority", "onchain.extensions",
  "onchain.holder_concentration", "onchain.genesis_hash", "onchain.observed_at",
  "assessment.decision", "assessment.policy_version", "assessment.label", "assessment.evidence_quality",
  "assessment.summary", "assessment.findings", "assessment.limitations",
];

it.each(fields)("detects a change to %s in either exported copy", (path) => {
  const { evidence_commitment, evidence_manifest } = buildTokenAssessment(snapshot, onchain).portable_evidence;
  const edited = structuredClone(evidence_manifest[0]);
  const [parent, leaf] = path.split(".");
  const record = (leaf ? edited[parent as "onchain" | "assessment"] : edited) as unknown as Record<string, unknown>;
  record[leaf ?? parent] = "different";
  expect(verifyTokenEvidenceCommitment({
    commitment: evidence_commitment,
    manifest: [edited],
  })).toEqual({ ok: false, reason: "evidence_commitment_digest_mismatch" });
  expect(verifyTokenEvidenceCommitment({
    commitment: { ...evidence_commitment, entries: [edited] },
    manifest: evidence_manifest,
  })).toEqual({ ok: false, reason: "evidence_commitment_digest_mismatch" });
});

it("rejects a v2 commitment relabeled as v1", () => {
  const { evidence_commitment, evidence_manifest } = buildTokenAssessment(snapshot, onchain).portable_evidence;
  expect(verifyTokenEvidenceCommitment({
    commitment: { ...evidence_commitment, schema: "token_trust_assessment_v1" },
    manifest: evidence_manifest,
  })).toEqual({ ok: false, reason: "evidence_commitment_digest_mismatch" });
});

it("rejects a mismatched provider contract and unrepresentable numeric input", () => {
  expect(() => buildTokenAssessment({ ...snapshot, coingecko_contract_address: null }, onchain))
    .toThrow("Token assessment observations do not match");
  expect(() => buildTokenAssessment({ ...snapshot, current_price_usd: Infinity }, onchain))
    .toThrow("Non-finite token assessment observations");
});
