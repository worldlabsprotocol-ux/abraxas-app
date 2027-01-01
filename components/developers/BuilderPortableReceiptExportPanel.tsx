"use client";

import { useEffect, useState } from "react";
import { Btn } from "@/components/redesign/ui";
import {
  fetchBuilderPortableExport,
  type BuilderPortableExportResult,
} from "@/lib/developers/builderPortableReceiptExport";
import { partnerSafeNextActions } from "@/lib/partner/integrationKit/trustContinuity/partnerSafeNextActions";

export function BuilderPortableReceiptExportPanel({ receiptId, launchpadContext }: { receiptId: string; launchpadContext?: { applicationId: string; challengeId: string } }) {
  const [version, setVersion] = useState(0);
  const [attempt, setAttempt] = useState<{ receiptId: string; version: number; result: BuilderPortableExportResult }>();
  const result = attempt?.receiptId === receiptId && attempt.version === version ? attempt.result : "loading";

  useEffect(() => {
    const controller = new AbortController();
    void fetchBuilderPortableExport(receiptId, controller.signal).then(outcome => {
      if (!controller.signal.aborted) setAttempt({ receiptId, version, result: outcome });
    });
    return () => controller.abort();
  }, [receiptId, version]);
  const verifyParams = new URLSearchParams({ mode: "receipt", receipt_id: receiptId });
  if (launchpadContext) {
    verifyParams.set("app", launchpadContext.applicationId);
    verifyParams.set("trust_challenge", launchpadContext.challengeId);
  }

  if (result === "loading") {
    return (
      <p className="abx-builder-portable-export" data-testid="builder-portable-export" role="status">
        Getting your receipt ready to check or download…
      </p>
    );
  }

  if (result.ok) {
    return (
      <div className="abx-builder-portable-export" data-testid="builder-portable-export">
        <p>
          <strong>Your signed receipt is ready.</strong> Check it online or download a copy to verify independently.
        </p>
        <div className="abx-builder-journey-actions">
          <Btn size="sm" href={`/verify?${verifyParams.toString()}`}>
            Open hosted verify
          </Btn>
          <Btn
            size="sm"
            variant="secondary"
            onClick={() => {
              const blob = new Blob([JSON.stringify(result.bundle, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const anchor = document.createElement("a");
              anchor.href = url;
              anchor.download = `portable-verification-${receiptId}.json`;
              anchor.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download receipt file
          </Btn>
        </div>
      </div>
    );
  }

  const failureCodes = [result.error, ...result.gaps];
  const actions = partnerSafeNextActions(failureCodes);

  return (
    <div className="abx-builder-portable-export" data-testid="builder-portable-export" role="status">
      <p>
        <strong>We couldn’t prepare a receipt file.</strong> Try again from this application.
      </p>
      <details>
        <summary>Technical details</summary>
        <p style={{ overflowWrap: "anywhere" }}>Receipt <code translate="no" className="notranslate">{receiptId}</code> · HTTP {result.httpStatus} · <code>{result.error}</code></p>
        {actions.length ? (
          <ul className="abx-builder-portable-export__actions">
            {actions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ul>
        ) : null}
      </details>
      <Btn size="sm" variant="secondary" onClick={() => setVersion(current => current + 1)}>
        Retry receipt export
      </Btn>
    </div>
  );
}