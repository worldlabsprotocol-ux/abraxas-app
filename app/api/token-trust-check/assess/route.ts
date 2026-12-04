/**
 * Token Trust Assessment API Route
 *
 * POST /api/token-trust-check/assess
 * Request: { mint: string }
 * Response: Assessment result with canonical evidence and verification status
 */

import { NextRequest, NextResponse } from "next/server";
import { resolveTokenEvidence } from "@/lib/tokenTrustCheck/coingeckoIntegration";
import { isValidSolanaMint } from "@/lib/tokenTrustCheck/mintAddress";
import { isTokenTrustCheckEnabled } from "@/lib/tokenTrustCheck/config";
import { readAssessmentBody, reserveTokenAssessment } from "@/lib/tokenTrustCheck/requestGuard";
import { evaluateTokenTrust, classifyDecisionForDisplay } from "@/lib/tokenTrustCheck/tokenTrustPolicy";
import { inspectSolanaMint } from "@/lib/tokenTrustCheck/solanaMint";
import {
  buildTokenEvidenceEntry,
  buildTokenEvidenceCommitment,
  exportPortableEvidence,
} from "@/lib/tokenTrustCheck/canonicalEvidence";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isTokenTrustCheckEnabled()) {
    return NextResponse.json({ error: "Token assessments are unavailable in this environment." }, { status: 503 });
  }
  try {
    let body: unknown;
    try {
      body = await readAssessmentBody(request);
    } catch (error) {
      const tooLarge = error instanceof RangeError;
      return NextResponse.json(
        { error: tooLarge ? "Assessment request exceeds 1 KiB." : "Invalid assessment request." },
        { status: tooLarge ? 413 : 400 },
      );
    }
    const mint = body && typeof body === "object" && "mint" in body ? body.mint : undefined;

    if (!mint || typeof mint !== "string") {
      return NextResponse.json(
        { error: "Missing or invalid mint address" },
        { status: 400 }
      );
    }

    if (!isValidSolanaMint(mint)) {
      return NextResponse.json(
        { error: "Invalid Solana mint address (must decode to a 32-byte public key)" },
        { status: 400 }
      );
    }

    try {
      const quota = await reserveTokenAssessment();
      if (!quota.allowed) {
        return NextResponse.json(
          { error: "Token assessment capacity is temporarily exhausted. Retry later." },
          { status: 429, headers: { "Retry-After": String(quota.retryAfterSec) } },
        );
      }
    } catch {
      return NextResponse.json({ error: "Token assessment quota protection is unavailable. Retry later." }, { status: 503 });
    }

    let onchain;
    try {
      onchain = await inspectSolanaMint(mint);
    } catch {
      return NextResponse.json(
        { error: "Could not confirm a finalized Solana mainnet mint. Check the address or retry." },
        { status: 422 },
      );
    }
    const evidenceSnapshot = await resolveTokenEvidence(mint);

    if (evidenceSnapshot.retrieval_error) {
      const missing = evidenceSnapshot.retrieval_failure === "not_found";
      if (evidenceSnapshot.upstream_diagnostic) {
        console.warn("[CoinGecko] Contract lookup failed", evidenceSnapshot.upstream_diagnostic);
      }
      return NextResponse.json(
        {
          error: missing
            ? "CoinGecko has no market data for this Solana mint."
            : "CoinGecko market data is temporarily unavailable. Retry in a moment.",
          decision: "unavailable",
        },
        { status: missing ? 404 : evidenceSnapshot.upstream_diagnostic?.status === 429 ? 503 : 502 },
      );
    }

    const policyEvaluation = evaluateTokenTrust(evidenceSnapshot);
    const classifiedDecision = classifyDecisionForDisplay(policyEvaluation.decision);

    const evidenceEntry = { ...buildTokenEvidenceEntry(evidenceSnapshot), onchain };
    const commitment = buildTokenEvidenceCommitment([evidenceEntry]);
    const portableEvidence = exportPortableEvidence(commitment);

    return NextResponse.json({
      success: true,
      mint,
      assessment: {
        decision: policyEvaluation.decision,
        label: classifiedDecision.label,
        summary: policyEvaluation.summary,
        findings: policyEvaluation.findings,
        limitations: policyEvaluation.limitations,
        evidence_quality: policyEvaluation.evidence_quality,
        policy_version: policyEvaluation.policy_version,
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
    });
  } catch (error) {
    console.error("[/api/token-trust-check/assess]", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
