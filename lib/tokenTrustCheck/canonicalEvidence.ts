/**
 * Canonical Evidence Representation and Hashing
 *
 * Produces deterministic, cryptographically-bound evidence for token assessments.
 * Compatible with Abraxas EvidenceCommitmentV1 format for independent verification.
 */

import { createHash } from "node:crypto";
import type { TokenEvidenceSnapshot } from "./tokenTrustPolicy";
import type { SolanaMintObservation } from "./solanaMint";
import { evidenceDigestInput } from "./evidenceDigestInput";
export { TOKEN_ASSESSMENT_EVIDENCE_SCHEMA, EVIDENCE_COMMITMENT_DOMAIN } from "./evidenceDigestInput";
import { TOKEN_ASSESSMENT_EVIDENCE_SCHEMA } from "./evidenceDigestInput";


/**
 * Canonical JSON serialization (deterministic across JavaScript environments)
 * Ensures identical hash for identical content, regardless of key order or whitespace.
 */

/**
 * Canonical evidence entry for token assessment.
 * Binds CoinGecko market data as a reusable fact.
 */
export interface TokenEvidenceEntry {
  onchain?: SolanaMintObservation;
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
 * Evidence commitment (compatible with Abraxas format).
 */
export interface TokenEvidenceCommitment {
  schema: typeof TOKEN_ASSESSMENT_EVIDENCE_SCHEMA;
  entries: TokenEvidenceEntry[];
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
export function computeTokenEvidenceCommitmentDigest(entries: TokenEvidenceEntry[]): string {
  // Hash with domain separation (prevents hash collisions across different contexts)
  return createHash("sha256")
    .update(evidenceDigestInput(entries), "utf8")
    .digest("hex");
}

/**
 * Build complete evidence commitment.
 */
export function buildTokenEvidenceCommitment(entries: TokenEvidenceEntry[]): TokenEvidenceCommitment {
  return {
    schema: TOKEN_ASSESSMENT_EVIDENCE_SCHEMA,
    entries: entries.slice().sort((a, b) => a.token_mint.localeCompare(b.token_mint)),
    digest: computeTokenEvidenceCommitmentDigest(entries),
    entry_count: entries.length,
    computed_at: new Date().toISOString(),
  };
}

/**
 * Verify evidence commitment integrity (critical for independent verification).
 *
 * This ensures that evidence hasn't been tampered with:
 * - Price changed
 * - Volume changed
 * - Timestamp altered
 * - Entries removed
 */
export function verifyTokenEvidenceCommitment(input: {
  commitment: TokenEvidenceCommitment | null | undefined;
  manifest: TokenEvidenceEntry[] | null | undefined;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.commitment) {
    return { ok: false, reason: "evidence_commitment_missing" };
  }
  if (!input.manifest) {
    return { ok: false, reason: "evidence_commitment_manifest_missing" };
  }
  if (input.commitment.schema !== TOKEN_ASSESSMENT_EVIDENCE_SCHEMA) {
    return { ok: false, reason: "evidence_commitment_schema_mismatch" };
  }
  if (input.commitment.entry_count !== input.manifest.length) {
    return { ok: false, reason: "evidence_commitment_entry_count_mismatch" };
  }

  const computedDigest = computeTokenEvidenceCommitmentDigest(input.manifest);
  if (computedDigest !== input.commitment.digest) {
    return { ok: false, reason: "evidence_commitment_digest_mismatch" };
  }

  return { ok: true };
}

/**
 * Export evidence for portable verification.
 *
 * This format allows a third party to verify the assessment independently,
 * without trusting the Token Trust Check application.
 */
export interface PortableTokenEvidence {
  schema_version: "1.0.0";
  mint_address: string;
  network: string;
  evidence_commitment: TokenEvidenceCommitment;
  evidence_manifest: TokenEvidenceEntry[];
  export_timestamp: string;
  source_application: "abraxas-token-trust-check";
  attribution: "Data by CoinGecko API";
}

export function exportPortableEvidence(commitment: TokenEvidenceCommitment): PortableTokenEvidence {
  return {
    schema_version: "1.0.0",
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
