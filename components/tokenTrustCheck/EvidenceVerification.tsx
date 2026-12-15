/**
 * Stage 3: Verify Evidence
 * Local integrity verification, export, and receipt status
 */

"use client";

import { useEffect, useState } from "react";
import {
  canonicalEvidenceJson,
  COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA,
  evidenceDigestInput,
  tokenEvidenceEnvelopeVersion,
} from "@/lib/tokenTrustCheck/evidenceDigestInput";
import type { TokenAssessmentResponse } from "@/lib/tokenTrustCheck/assessment";

interface EvidenceVerificationProps {
  assessment: TokenAssessmentResponse;
  mint: string;
  onBack?: () => void;
  onReset?: () => void;
}

export function EvidenceVerification({
  assessment,
  mint,
  onBack,
  onReset,
}: EvidenceVerificationProps) {
  const [showExport, setShowExport] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  const [integrity, setIntegrity] = useState("Checking unsigned evidence…");

  useEffect(() => {
    const portable = assessment.portable_evidence;
    let active = true;
    async function check() {
      try {
        const manifest = portable.evidence_manifest;
        const { schema, entries, entry_count } = portable.evidence_commitment;
        const input = evidenceDigestInput(manifest, schema);
        const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
        const digest = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const matches = digest === portable.evidence_commitment.digest && digest === assessment.evidence.digest
          && portable.schema_version === tokenEvidenceEnvelopeVersion(schema)
          && manifest.length === 1 && entry_count === 1
          && (schema !== COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA ||
            (evidenceDigestInput(entries, schema) === input &&
              canonicalEvidenceJson(manifest[0].assessment) === canonicalEvidenceJson(assessment.assessment) &&
              manifest[0].coingecko_contract_address === mint &&
              portable.network === manifest[0].network))
          && portable.mint_address === mint && manifest[0].token_mint === mint
          && manifest[0].onchain?.address === mint;
        if (active) setIntegrity(matches ? "Unsigned evidence digest matches" : "Unsigned evidence integrity check failed");
      } catch {
        if (active) setIntegrity("Unsigned evidence integrity check unavailable");
      }
    }
    void check();
    return () => { active = false; };
  }, [assessment, mint]);

  const handleCopyDigest = async () => {
    setCopyStatus("copying");
    try {
      await navigator.clipboard.writeText(assessment.evidence.digest);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  };

  const handleExportJSON = () => {
    const json = JSON.stringify(assessment.portable_evidence, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `token-evidence-${mint.substring(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Title */}
      <div>
        <h2 className="text-xl font-semibold text-gray-50">Verify Evidence</h2>
        <p className="mt-1 text-sm text-gray-400">
          Evidence integrity and receipt status
        </p>
      </div>

      {/* Evidence Digest */}
      <div className="space-y-2">
        <label htmlFor="token-evidence-digest" className="block text-sm font-semibold text-gray-50">Evidence Digest</label>
        <p className="text-xs text-gray-500 mb-2">
          SHA-256 commitment of canonical evidence. Any change to price, volume, or timestamp produces a different hash.
        </p>
        <div className="relative">
          <input
            id="token-evidence-digest"
            type="text"
            value={assessment.evidence.digest}
            readOnly
            className="w-full rounded-lg border border-gray-700 bg-gray-900 px-4 py-2 font-mono text-xs text-gray-300"
          />
          <button
            type="button"
            disabled={copyStatus === "copying"}
            onClick={() => void handleCopyDigest()}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-500 hover:text-gray-300"
          >
            {copyStatus === "copying" ? "Copying…" : "Copy digest"}
          </button>
        </div>
      </div>

      <p role="status">{copyStatus === "copied" ? "Digest copied." : copyStatus === "failed"
        ? "Clipboard unavailable. Select the digest and copy it manually." : ""}</p>

      {/* Verification Status */}
      <p role="status" className="rounded-lg border border-gray-800 p-4 text-sm">{integrity}</p>

      {/* Receipt Status */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-gray-50">Receipt Status</label>
        <div className="rounded-lg border border-yellow-500/20 bg-yellow-500/5 p-4">
          <div className="flex items-start gap-3">
            <div className="text-yellow-400 mt-0.5">⚠</div>
            <div>
              <p className="text-sm font-semibold text-yellow-300">Assessment Unsigned</p>
              <p className="mt-1 text-xs text-yellow-200">
                This is an unsigned evidence export. Authentic receipt generation requires backend Abraxas issuer integration.
              </p>
              <p className="mt-2 text-xs text-yellow-300">
                <strong>What this means:</strong> You can verify evidence integrity locally, but only a cryptographically signed receipt from Abraxas can prove issuer authority.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Evidence Export */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-gray-50">Export Evidence</label>
        <p className="text-xs text-gray-500 mb-2">
          Download portable evidence for independent verification or archival.
        </p>
        <button
          onClick={() => setShowExport(!showExport)}
          className="w-full rounded-lg border border-gray-700 bg-gray-900/50 px-4 py-2 text-sm font-semibold text-gray-300 hover:bg-gray-900 transition-colors"
        >
          {showExport ? "Hide" : "Show"} Portable Evidence
        </button>

        {showExport && (
          <div className="mt-3 rounded-lg border border-gray-700 bg-gray-900 p-3">
            <pre className="overflow-x-auto text-xs text-gray-400 max-h-64 font-mono">
              {JSON.stringify(assessment.portable_evidence, null, 2).substring(0, 500)}...
            </pre>
            <button
              onClick={handleExportJSON}
              className="mt-3 w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              Download Full Evidence JSON
            </button>
          </div>
        )}
      </div>

      {/* How to Verify */}
      <div className="rounded-lg border border-gray-800 bg-gray-900/50 p-4 space-y-2">
        <h4 className="text-sm font-semibold text-gray-50">Independent Verification</h4>
        <ol className="text-xs text-gray-400 space-y-1 ml-3 list-decimal">
          <li>Download evidence JSON</li>
          <li>Recompute commitment digest of evidence manifest</li>
          <li>Compare with exported digest</li>
          <li>A match checks consistency. Anyone can recompute an unsigned digest.</li>
        </ol>
      </div>

      {onBack && onReset && <div className="flex gap-3 border-t border-gray-800 pt-6">
        <button
          onClick={onBack}
          className="flex-1 rounded-lg border border-gray-700 px-4 py-2 text-sm font-semibold text-gray-300 hover:bg-gray-900/50 transition-colors"
        >
          ← Back
        </button>
        <button
          onClick={onReset}
          data-primary
          className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
        >
          Check Another Token
        </button>
      </div>}
    </div>
  );
}
