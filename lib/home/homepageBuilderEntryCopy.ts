// FILE: lib/home/homepageBuilderEntryCopy.ts
// Plain-language builder entry (benefit before protocol vocabulary).

export const HOMEPAGE_BUILDER_EYEBROW = "Build with Abraxas";

export const HOMEPAGE_BUILDER_TAGLINE = "Quick start";

export const HOMEPAGE_BUILDER_LEAD =
  "See how Abraxas protects an action in a real sandbox—no protocol homework first.";

export const HOMEPAGE_BUILDER_STEPS = [
  {
    id: "connect",
    title: "Connect wallet",
    detail: "Link your wallet so Abraxas knows who is authorizing.",
  },
  {
    id: "try",
    title: "Try an action",
    detail: "Run one permitted sandbox step with your explicit approval.",
  },
  {
    id: "proof",
    title: "See your proof",
    detail: "Review the receipt and verify it outside Abraxas.",
  },
] as const;

export const HOMEPAGE_BUILDER_START_SANDBOX = "Start sandbox";

export const HOMEPAGE_BUILDER_EXECUTION_PAUSED =
  "Creating a sandbox and saving new proofs are temporarily unavailable. You can still check a proof you already have.";

export const HOMEPAGE_BUILDER_DISCOVERY_OPTIONAL_SUMMARY = "Customize integration type (optional)";