"use client";
// FILE: components/home/HomeUnifiedProductEntry.tsx

import { useEffect } from "react";
import { LazyHomeSection } from "@/components/home/LazyHomeSection";
import { HomeNativeSandboxChapter } from "@/components/home/HomeNativeSandboxChapter";
import { HomeTrustExecutionAvailability } from "@/components/home/HomeTrustExecutionAvailability";
import {
  BUILD_WITH_ABRAXAS_SECTION_ID,
  LEGACY_START_SANDBOX_HASH,
} from "@/lib/home/experienceAbraxasCopy";
import {
  activateHomepageStartBuilding,
  isHomepageStartBuildingHash,
} from "@/lib/home/homepageStartBuilding";

const LEGACY_HASH_REDIRECTS: Record<string, string> = {
  "how-abraxas-works": "protocol-infrastructure",
  "chapter-how": "protocol-infrastructure",
  "chapter-evidence": "protocol-infrastructure",
  "chapter-build-wrap": BUILD_WITH_ABRAXAS_SECTION_ID,
  "start-sandbox": BUILD_WITH_ABRAXAS_SECTION_ID,
  [LEGACY_START_SANDBOX_HASH]: BUILD_WITH_ABRAXAS_SECTION_ID,
  "token-check": "experience-abraxas",
};

export function HomeUnifiedProductEntry() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const id = window.location.hash.replace(/^#/, "");
    const target = LEGACY_HASH_REDIRECTS[id];
    if (target && window.location.hash !== `#${target}`) {
      window.history.replaceState(null, "", `#${target}`);
    }
    const syncBuilderHash = () => {
      if (isHomepageStartBuildingHash()) {
        activateHomepageStartBuilding();
      }
    };
    syncBuilderHash();
    window.addEventListener("hashchange", syncBuilderHash);
    return () => window.removeEventListener("hashchange", syncBuilderHash);
  }, []);

  return (
    <section
      id={BUILD_WITH_ABRAXAS_SECTION_ID}
      className="abx-home-unified-entry"
      aria-label="Build with Abraxas"
    >
      <LazyHomeSection minHeight="10rem" eager>
        <HomeTrustExecutionAvailability />
        <HomeNativeSandboxChapter />
      </LazyHomeSection>
    </section>
  );
}
