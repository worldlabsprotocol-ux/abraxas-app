// FILE: lib/home/homepageStartBuilding.ts
// Start building — focus builder workspace without implying a policy choice.

import { dispatchHomepageWorkspaceFocus, focusHomepageBuilderWorkspace } from "@/lib/home/homepageWorkspaceFocus";
import {
  BUILD_WITH_ABRAXAS_SECTION_ID,
  LEGACY_START_SANDBOX_HASH,
} from "@/lib/home/experienceAbraxasCopy";

/** No automatic policy pack — users choose a goal in optional discovery. */
export function primeHomepageBuilderEntryIfNeeded(): boolean {
  return false;
}

/** Header/hero builder entry — same page, workspace visible when user opts in. */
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