// FILE: lib/home/experienceAbraxasCopy.ts
// Verification-first first-user discovery (no wallet or sandbox required).

export const EXPERIENCE_ABRAXAS_SECTION_ID = "experience-abraxas" as const;
export const EXPERIENCE_ABRAXAS_VERIFY_ANCHOR = "experience-abraxas-verify" as const;
export const BUILD_WITH_ABRAXAS_SECTION_ID = "build-with-abraxas" as const;

/** @deprecated Legacy hash — redirects to build-with-abraxas */
export const LEGACY_START_SANDBOX_HASH = "start-sandbox" as const;

export const EXPERIENCE_ABRAXAS_EYEBROW = "Abraxas";
export const EXPERIENCE_ABRAXAS_MISSION = "Making digital trust independently verifiable.";
export const EXPERIENCE_ABRAXAS_HEADLINE = "Don't just trust it. Verify it.";
export const EXPERIENCE_ABRAXAS_LEAD =
  "Know who authorized an action, what was allowed, and whether the evidence holds up. Without handing over control of your data.";
export const EXPERIENCE_ABRAXAS_PROOF_QUESTIONS = [
  "What was verified?",
  "Why should I trust the result?",
  "Can I verify it myself?",
] as const;

export const EXPERIENCE_PRIMARY_VERIFY_CTA = "Verify proof";
export const EXPERIENCE_SECONDARY_TOKEN_CTA = "Check a token";

export const SYNTHETIC_TEACHING_BANNER_TITLE = "Illustrative teaching evidence only";
export const SYNTHETIC_TEACHING_BANNER_BODY =
  "This walkthrough uses committed sandbox fixtures to show how independent verification works. It is not a production-issued receipt, not a presently permitted production action, and not evidence of a real user journey. Download the portable bundle and verify it with @abraxas/independent-verifier without Abraxas login or hosted trust roots.";

export const SYNTHETIC_BUNDLE_DOWNLOAD_PATH = "/api/developers/verification-first/synthetic-bundle";

/** Primary first, token secondary, build after value is understood. */
export const EXPERIENCE_ABRAXAS_ACTIONS = [
  {
    id: "verify_receipt",
    step: "1",
    emphasis: "primary" as const,
    title: "Verify proof",
    status: "Teaching fixtures",
    body: "Inspect a portable teaching bundle and see the cryptographic phases an independent verifier runs—clearly separated from production issuance.",
    href: `#${EXPERIENCE_ABRAXAS_VERIFY_ANCHOR}`,
    cta: EXPERIENCE_PRIMARY_VERIFY_CTA,
  },
  {
    id: "token_check",
    step: "2",
    emphasis: "secondary" as const,
    title: "Check a token",
    status: "Live observation",
    body: "Inspect Solana token evidence with the public Token Check (permissionless; separate from receipt verification).",
    href: "/token-trust-check",
    cta: "Open Token Check",
  },
  {
    id: "build",
    step: "3",
    emphasis: "tertiary" as const,
    title: "Build with Abraxas",
    status: "Optional",
    body: "Create an integration when you need signed action gates and execution—after you understand what verification establishes.",
    href: `#${BUILD_WITH_ABRAXAS_SECTION_ID}`,
    cta: "Open Builder",
  },
] as const;

export const EXPERIENCE_VERIFY_SUMMARY_HEADING = "Inspect the proof, not just the checkmark";

export const TRUST_EXECUTION_DEGRADED_HEADLINE = "Stateful sandbox execution is unavailable";
export const TRUST_EXECUTION_DEGRADED_DETAIL =
  "Wallet-signed sandbox actions need a healthy transactional store, including harness receipt persistence. Teaching verification above does not use that store. Start sandbox stays off until this banner clears.";