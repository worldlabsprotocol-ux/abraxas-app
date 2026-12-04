/**
 * Type definitions for Token Trust Check API responses
 */

import type { PortableTokenEvidence } from "@/lib/tokenTrustCheck/canonicalEvidence";

export interface TokenAssessmentResponse {
  success: true;
  mint: string;
  assessment: {
    decision: "sufficient_evidence" | "limited_evidence" | "inconclusive" | "unavailable";
    label: string;
    summary: string;
    findings: string[];
    limitations: string[];
    evidence_quality: "high" | "medium" | "low";
    policy_version: string;
  };
  evidence: {
    digest: string;
    entry_count: number;
    timestamp: string;
  };
  portable_evidence: PortableTokenEvidence;
  verification_options: {
    can_verify_evidence: boolean;
    receipt_issuance_status: string;
  };
}

export interface VerificationResult {
  result: "verified" | "failed" | "unable_to_verify";
  token_mint: string;
  evidence_valid: boolean;
  evidence_digest_match: boolean;
  entry_count_match: boolean;
  no_tampering_detected: boolean;
  checks_performed: string[];
  failures: string[];
  details: Record<string, unknown>;
}
