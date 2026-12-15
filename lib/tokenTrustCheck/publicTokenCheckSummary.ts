import type { TokenAssessmentResponse } from "@/lib/tokenTrustCheck/assessment";

export function shortenEvidenceDigest(digest: string): string {
  if (digest.length <= 24) return digest;
  return `${digest.slice(0, 12)}…${digest.slice(-8)}`;
}

/** Top policy findings for the public result card (observational, not investment advice). */
export function publicTokenCheckEvidencePoints(assessment: TokenAssessmentResponse, limit = 3): string[] {
  const fromPolicy = assessment.assessment.findings.filter(Boolean).slice(0, limit);
  if (fromPolicy.length >= limit) return fromPolicy;

  const manifest = assessment.portable_evidence.evidence_manifest[0];
  const extras: string[] = [];
  if (manifest?.observation_timestamp) {
    extras.push(`Market observation captured ${new Date(manifest.observation_timestamp).toUTCString()}.`);
  }
  if (manifest?.onchain?.slot) {
    extras.push(`On-chain mint read at finalized slot ${manifest.onchain.slot}.`);
  }

  const digest = assessment.evidence.digest;
  extras.push(`Evidence commitment digest ${shortenEvidenceDigest(digest)}.`);

  return [...fromPolicy, ...extras].slice(0, limit);
}