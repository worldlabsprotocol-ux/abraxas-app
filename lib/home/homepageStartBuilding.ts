// FILE: lib/home/homepageStartBuilding.ts
// Start building — open inline workspace with sensible defaults (no mandatory discovery gate).

import {
  isHomeBuilderDiscoveryComplete,
  writeHomeBuilderDiscoveryIntent,
  type HomeBuilderPlatformId,
} from "@/lib/home/homeBuilderDiscovery";
import type { PolicyPackId } from "@/lib/partner/launchpad/policyPacks";
import { dispatchHomepageWorkspaceFocus, focusHomepageBuilderWorkspace } from "@/lib/home/homepageWorkspaceFocus";
import {
  BUILD_WITH_ABRAXAS_SECTION_ID,
  LEGACY_START_SANDBOX_HASH,
} from "@/lib/home/experienceAbraxasCopy";

const DEFAULT_START_PLATFORM: HomeBuilderPlatformId = "exploring";
const DEFAULT_START_POLICY_PACK: PolicyPackId = "age_21_retail";

/** Seed a beginner-safe policy choice so the workspace can render without a multi-step quiz. */
export function primeHomepageBuilderEntryIfNeeded(): boolean {
  if (typeof window === "undefined") return false;
  if (isHomeBuilderDiscoveryComplete()) return false;
  writeHomeBuilderDiscoveryIntent({
    platform: DEFAULT_START_PLATFORM,
    policyPackId: DEFAULT_START_POLICY_PACK,
  });
  return true;
}

/** Header/hero Start building — same page, authorized flow visible immediately. */
export function activateHomepageStartBuilding(): void {
  if (typeof window === "undefined") return;
  const onHome = window.location.pathname === "/" || window.location.pathname === "";
  if (!onHome) return;

  primeHomepageBuilderEntryIfNeeded();

  const hash = window.location.hash.replace(/^#/, "");
  if (hash !== BUILD_WITH_ABRAXAS_SECTION_ID && hash !== LEGACY_START_SANDBOX_HASH) {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${BUILD_WITH_ABRAXAS_SECTION_ID}`);
  }

  dispatchHomepageWorkspaceFocus();
  window.requestAnimationFrame(() => focusHomepageBuilderWorkspace());
}

export function isHomepageStartBuildingHash(): boolean {
  if (typeof window === "undefined") return false;
  const hash = window.location.hash.replace(/^#/, "");
  return hash === BUILD_WITH_ABRAXAS_SECTION_ID || hash === LEGACY_START_SANDBOX_HASH;
}