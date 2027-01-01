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

export const SYNTHETIC_TEACHING_BANNER_TITLE = "Practice example only";
export const SYNTHETIC_TEACHING_BANNER_BODY =
  "This example was made for practice. It does not record a real approval or grant permission to act. You can download it and use an independent checker without signing in.";

export const SYNTHETIC_BUNDLE_DOWNLOAD_PATH = "/api/developers/verification-first/synthetic-bundle";

/** Primary first, token secondary, build after value is understood. */
export const EXPERIENCE_ABRAXAS_ACTIONS = [
  {
    id: "verify_receipt",
    step: "1",
    emphasis: "primary" as const,
    title: "Verify proof",
    status: "Practice example",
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

export const EXPERIENCE_VERIFY_SUMMARY_HEADING = "What does a proof tell you?";

export const TRUST_EXECUTION_DEGRADED_HEADLINE = "Sandbox setup is temporarily unavailable";
export const TRUST_EXECUTION_DEGRADED_DETAIL =
  "You can still check an existing proof or open Passport. Creating a sandbox and saving new proofs are temporarily unavailable.";