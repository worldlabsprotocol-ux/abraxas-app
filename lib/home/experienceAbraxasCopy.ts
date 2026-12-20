// FILE: lib/home/experienceAbraxasCopy.ts
// Verification-first first-user discovery (no wallet or sandbox required).

export const EXPERIENCE_ABRAXAS_SECTION_ID = "experience-abraxas" as const;
export const BUILD_WITH_ABRAXAS_SECTION_ID = "build-with-abraxas" as const;

/** @deprecated Legacy hash — redirects to build-with-abraxas */
export const LEGACY_START_SANDBOX_HASH = "start-sandbox" as const;

export const EXPERIENCE_ABRAXAS_EYEBROW = "Experience Abraxas";
export const EXPERIENCE_ABRAXAS_HEADLINE = "See what you can verify";
export const EXPERIENCE_ABRAXAS_LEAD =
  "Explore real evidence and learn how independent verification works. No wallet or setup required.";

export const EXPERIENCE_ABRAXAS_ACTIONS = [
  {
    id: "token_check",
    step: "1",
    title: "Check a token",
    status: "Already live",
    body: "Inspect Solana token evidence using the existing public Token Check.",
    href: "/token-trust-check",
    cta: "Open Token Check",
  },
  {
    id: "verify_receipt",
    step: "2",
    title: "Verify a receipt",
    status: "Teaching bundle",
    body: "Inspect an authentic portable evidence bundle and see what an independent verifier can establish.",
    href: `#${EXPERIENCE_ABRAXAS_SECTION_ID}-verify`,
    cta: "Open Verifier",
  },
  {
    id: "build",
    step: "3",
    title: "Build with Abraxas",
    status: "When you're ready",
    body: "Create an integration when you need to authorize and execute actions in your application.",
    href: `#${BUILD_WITH_ABRAXAS_SECTION_ID}`,
    cta: "Open Builder",
  },
] as const;

export const EXPERIENCE_VERIFY_SUMMARY_HEADING = "What independent verification establishes";

export const TRUST_EXECUTION_DEGRADED_HEADLINE = "Stateful sandbox execution is temporarily unavailable";
export const TRUST_EXECUTION_DEGRADED_DETAIL =
  "Creating a workspace may still work, but one-time authorization tests and wallet-control execution need a healthy Production trust-execution store. Independent verification above does not depend on that store.";