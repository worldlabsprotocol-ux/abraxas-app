/**
 * Canonical Evidence Representation and Hashing
 *
 * Produces deterministic, cryptographically-bound evidence for token assessments.
 * This commitment supports unsigned evidence integrity checks.
 */

import { createHash } from "node:crypto";
import type { TokenEvidenceSnapshot, TokenTrustAssessmentExplanation } from "./tokenTrustPolicy";
import type { decodeMint, SolanaMintObservation } from "./solanaMint";
import {
  COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA,
  evidenceDigestInput,
  TOKEN_ASSESSMENT_EVIDENCE_SCHEMA,
  tokenEvidenceEnvelopeVersion,
  type TokenEvidenceSchema,
} from "./evidenceDigestInput";
export { TOKEN_ASSESSMENT_EVIDENCE_SCHEMA, EVIDENCE_COMMITMENT_DOMAIN } from "./evidenceDigestInput";

/**
 * Canonical evidence entry for token assessment.
 * Binds CoinGecko market data as a reusable fact.
 */
export interface TokenEvidenceEntry {
  onchain?: ReturnType<typeof decodeMint>;
  dependency_type: "reusable_fact";
  source: "coingecko";
  token_mint: string;
  network: "mainnet" | "devnet" | "testnet";
  coingecko_id: string | null;
  observation_timestamp: string;
  price_usd: number | null;
  market_cap_usd: number | null;
  volume_24h_usd: number | null;
}

/**
 * Unsigned Token Trust Check evidence commitment.
 */
export interface CompleteTokenEvidenceEntry extends TokenEvidenceEntry {
  onchain: SolanaMintObservation;
  coingecko_contract_address: string;
  token_name: string | null;
  token_symbol: string | null;
  price_retrieved_at: string | null;
  price_change_24h_pct: number | null;
  volume_to_market_cap_ratio: number | null;
  liquidity_available: boolean;
  data_freshness_minutes: number | null;
  retrieval_error: string | null;
  assessment: TokenTrustAssessmentExplanation & { label: string };
}

export interface TokenEvidenceCommitment<Entry extends TokenEvidenceEntry = TokenEvidenceEntry> {
  schema: TokenEvidenceSchema;
  entries: Entry[];
  digest: string; // SHA-256 hex
  entry_count: number;
  computed_at: string; // ISO 8601 timestamp
}

/**
 * Build a canonical evidence entry from token snapshot.
 */
export function buildTokenEvidenceEntry(evidence: TokenEvidenceSnapshot): TokenEvidenceEntry {
  return {
    dependency_type: "reusable_fact",
    source: "coingecko",
    token_mint: evidence.solana_mint,
    network: evidence.network,
    coingecko_id: evidence.coingecko_id,
    observation_timestamp: evidence.observation_timestamp,
    price_usd: evidence.current_price_usd,
    market_cap_usd: evidence.market_cap_usd,
    volume_24h_usd: evidence.trading_volume_24h_usd,
  };
}

/**
 * Compute evidence commitment digest (SHA-256 of canonical entries).
 *
 * This ensures that any change to evidence (price, volume, timestamp)
 * produces a different hash, binding the assessment to specific evidence.
 */
export function computeTokenEvidenceCommitmentDigest(
  entries: readonly TokenEvidenceEntry[],
  schema: TokenEvidenceSchema = TOKEN_ASSESSMENT_EVIDENCE_SCHEMA,
): string {
  // Hash with domain separation (prevents hash collisions across different contexts)
  return createHash("sha256")
    .update(evidenceDigestInput(entries, schema), "utf8")
    .digest("hex");
}

/**
 * Build complete evidence commitment.
 */
export function buildTokenEvidenceCommitment<Entry extends TokenEvidenceEntry>(
  entries: Entry[],
  schema: TokenEvidenceSchema = TOKEN_ASSESSMENT_EVIDENCE_SCHEMA,
): TokenEvidenceCommitment<Entry> {
  return {
    schema,
    entries: entries.slice().sort((a, b) => a.token_mint.localeCompare(b.token_mint)),
    digest: computeTokenEvidenceCommitmentDigest(entries, schema),
    entry_count: entries.length,
    computed_at: new Date().toISOString(),
  };
}

/**
 * Recompute the digest of the supplied unsigned manifest.
 *
 * A mismatch detects changes relative to the supplied digest.
 */
export function verifyTokenEvidenceCommitment(input: {
  commitment: TokenEvidenceCommitment | null | undefined;
  manifest: TokenEvidenceEntry[] | null | undefined;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.commitment) {
    return { ok: false, reason: "evidence_commitment_missing" };
  }
  if (!Array.isArray(input.manifest)) {
    return { ok: false, reason: "evidence_commitment_manifest_missing" };
  }
  if (input.commitment.schema !== TOKEN_ASSESSMENT_EVIDENCE_SCHEMA &&
      input.commitment.schema !== COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA) {
    return { ok: false, reason: "evidence_commitment_schema_mismatch" };
  }
  if (input.commitment.entry_count !== input.manifest.length) {
    return { ok: false, reason: "evidence_commitment_entry_count_mismatch" };
  }

  const { schema, entries, digest } = input.commitment;
  if (schema !== TOKEN_ASSESSMENT_EVIDENCE_SCHEMA &&
      (input.manifest.length !== 1 || !Array.isArray(entries) || entries.length !== 1)) {
    return { ok: false, reason: "evidence_commitment_entry_count_mismatch" };
  }
  const computedDigest = computeTokenEvidenceCommitmentDigest(input.manifest, schema);
  if (schema !== TOKEN_ASSESSMENT_EVIDENCE_SCHEMA &&
      computeTokenEvidenceCommitmentDigest(entries, schema) !== digest) {
    return { ok: false, reason: "evidence_commitment_digest_mismatch" };
  }
  if (computedDigest !== digest) {
    return { ok: false, reason: "evidence_commitment_digest_mismatch" };
  }

  return { ok: true };
}

/**
 * Export evidence for portable verification.
 *
 * A third party can recompute the digest from this export.
 */
export interface PortableTokenEvidence<Entry extends TokenEvidenceEntry = TokenEvidenceEntry> {
  schema_version: ReturnType<typeof tokenEvidenceEnvelopeVersion>;
  mint_address: string;
  network: string;
  evidence_commitment: TokenEvidenceCommitment<Entry>;
  evidence_manifest: Entry[];
  export_timestamp: string;
  source_application: "abraxas-token-trust-check";
  attribution: "Data by CoinGecko API";
}

export function exportPortableEvidence<Entry extends TokenEvidenceEntry>(
  commitment: TokenEvidenceCommitment<Entry>,
): PortableTokenEvidence<Entry> {
  return {
    schema_version: tokenEvidenceEnvelopeVersion(commitment.schema),
    mint_address: commitment.entries[0]?.token_mint ?? "unknown",
    network: commitment.entries[0]?.network ?? "unknown",
    evidence_commitment: commitment,
    evidence_manifest: commitment.entries,
    export_timestamp: new Date().toISOString(),
    source_application: "abraxas-token-trust-check",
    attribution: "Data by CoinGecko API",
  };
}

/**
 * Serialize evidence to JSON for display/export.
 */
export function serializePortableEvidence(evidence: PortableTokenEvidence): string {
  return JSON.stringify(evidence, null, 2);
}
