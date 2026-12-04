import {
  buildTokenEvidenceCommitment,
  buildTokenEvidenceEntry,
  exportPortableEvidence,
  type PortableTokenEvidence,
} from "./canonicalEvidence";
import type { SolanaMintObservation } from "./solanaMint";
import {
  classifyDecisionForDisplay,
  evaluateTokenTrust,
  type TokenEvidenceSnapshot,
  type TokenTrustAssessmentExplanation,
} from "./tokenTrustPolicy";

export interface TokenAssessmentResponse {
  success: true;
  mint: string;
  assessment: TokenTrustAssessmentExplanation & {
    label: string;
  };
  evidence: {
    digest: string;
    entry_count: number;
    timestamp: string;
  };
  portable_evidence: PortableTokenEvidence;
  verification_options: {
    can_verify_evidence: true;
    receipt_issuance_status: "blocked";
  };
}

/** Apply the official policy to provider observations and produce portable unsigned evidence. */
export function buildTokenAssessment(
  evidenceSnapshot: TokenEvidenceSnapshot,
  onchain: SolanaMintObservation,
): TokenAssessmentResponse {
  if (evidenceSnapshot.solana_mint !== onchain.address || evidenceSnapshot.network !== onchain.network) {
    throw new Error("Token assessment observations do not match");
  }

  const policyEvaluation = evaluateTokenTrust(evidenceSnapshot);
  const classifiedDecision = classifyDecisionForDisplay(policyEvaluation.decision);

  const evidenceEntry = { ...buildTokenEvidenceEntry(evidenceSnapshot), onchain };
  const commitment = buildTokenEvidenceCommitment([evidenceEntry]);
  const portableEvidence = exportPortableEvidence(commitment);

  return {
    success: true,
    mint: evidenceSnapshot.solana_mint,
    assessment: {
      ...policyEvaluation,
      label: classifiedDecision.label,
    },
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
