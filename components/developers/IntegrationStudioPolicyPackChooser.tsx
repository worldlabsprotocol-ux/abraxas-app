"use client";

import type { PolicyPackId } from "@/lib/partner/launchpad/policyPacks";
import { listStudioPackSummaries } from "@/lib/partner/integrationStudio/catalog";

export function IntegrationStudioPolicyPackChooser({
  packId,
  onPackIdChange,
  testId = "integration-studio-policy-pack-chooser",
}: {
  packId: PolicyPackId | null;
  onPackIdChange: (packId: PolicyPackId) => void;
  testId?: string;
}) {
  const packs = listStudioPackSummaries();

  return (
    <div data-testid={testId}>
      {!packId ? (
        <p role="status" className="abx-studio-policy-pack-chooser__hint">
          Select one pack to continue. Abraxas supports age gates, wallet control, membership, provenance, and
          institutional protocol access—not identity verification by default.
        </p>
      ) : null}
      <div className="abx-studio-pack-grid">
        {packs.map((pack) => (
          <button
            key={pack.pack_id}
            type="button"
            className={
              pack.pack_id === packId
                ? "abx-studio-pack-chip abx-studio-pack-chip--selected"
                : "abx-studio-pack-chip"
            }
            aria-pressed={pack.pack_id === packId}
            onClick={() => onPackIdChange(pack.pack_id)}
          >
            {pack.display_name}
          </button>
        ))}
      </div>
    </div>
  );
}