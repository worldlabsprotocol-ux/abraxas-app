import {
  buildTokenEvidenceCommitment,
  buildTokenEvidenceEntry,
  exportPortableEvidence,
  type CompleteTokenEvidenceEntry,
  type PortableTokenEvidence,
} from "./canonicalEvidence";
import { COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA } from "./evidenceDigestInput";
import type { SolanaMintObservation } from "./solanaMint";
import {
  classifyDecisionForDisplay,
  evaluateTokenTrust,
  type TokenEvidenceSnapshot,
} from "./tokenTrustPolicy";

export interface TokenAssessmentResponse {
  success: true;
  mint: string;
  assessment: CompleteTokenEvidenceEntry["assessment"];
  evidence: {
    digest: string;
    entry_count: number;
    timestamp: string;
  };
  portable_evidence: PortableTokenEvidence<CompleteTokenEvidenceEntry>;
  verification_options: {
    can_verify_evidence: true;
    receipt_issuance_status: "blocked";
  };
}

/** Apply the official policy to provider observations and produce portable unsigned evidence. */
export function buildTokenAssessment(
  evidenceSnapshot: TokenEvidenceSnapshot & { coingecko_contract_address: string | null },
  onchain: SolanaMintObservation,
): TokenAssessmentResponse {
  if (evidenceSnapshot.solana_mint !== onchain.address ||
      evidenceSnapshot.coingecko_contract_address !== onchain.address ||
      evidenceSnapshot.network !== onchain.network) {
    throw new Error("Token assessment observations do not match");
  }

  const { current_price_usd, market_cap_usd, trading_volume_24h_usd, data_freshness_minutes } = evidenceSnapshot;
  if ([current_price_usd, market_cap_usd, trading_volume_24h_usd, data_freshness_minutes]
    .some((value) => value !== null && !Number.isFinite(value))) {
    throw new Error("Non-finite token assessment observations");
  }

  const policyEvaluation = evaluateTokenTrust(evidenceSnapshot);
  const classifiedDecision = classifyDecisionForDisplay(policyEvaluation.decision);

  const assessment = { ...policyEvaluation, label: classifiedDecision.label };
  const evidenceEntry: CompleteTokenEvidenceEntry = {
    ...buildTokenEvidenceEntry(evidenceSnapshot),
    onchain,
    coingecko_contract_address: evidenceSnapshot.coingecko_contract_address,
    token_name: evidenceSnapshot.token_name,
    token_symbol: evidenceSnapshot.token_symbol,
    price_retrieved_at: evidenceSnapshot.price_retrieved_at,
    liquidity_available: evidenceSnapshot.liquidity_available,
    data_freshness_minutes,
    retrieval_error: evidenceSnapshot.retrieval_error,
    assessment,
  };
  const commitment = buildTokenEvidenceCommitment([evidenceEntry], COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA);
  const portableEvidence = exportPortableEvidence(commitment);

  return {
    success: true,
    mint: evidenceSnapshot.solana_mint,
    assessment,
    evidence: {
      digest: commitment.digest,
      entry_count: commitment.entry_count,
      timestamp: commitment.computed_at,
    },
    portable_evidence: portableEvidence,
    verification_options: {
      can_verify_evidence: true,
      receipt_issuance_status: "blocked",
    },
  };
}
