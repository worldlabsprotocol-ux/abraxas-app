// FILE: lib/home/homepageBuilderEntryCopy.ts
// Plain-language builder entry (benefit before protocol vocabulary).

export const HOMEPAGE_BUILDER_EYEBROW = "Build with Abraxas";

export const HOMEPAGE_BUILDER_TAGLINE = "Make every action verifiable.";

export const HOMEPAGE_BUILDER_LEAD =
  "Give your application a way to prove who authorized an action, what was permitted, and whether the evidence is still valid. Wallet Control and other advanced execution packs live here — after you have verified how evidence works above.";

export const HOMEPAGE_BUILDER_STEPS = [
  {
    id: "workspace",
    title: "Create your workspace",
    detail: "Set up an application with an authorized sandbox key.",
  },
  {
    id: "connect",
    title: "Connect your application",
    detail: "Choose what your application can request or verify.",
  },
  {
    id: "verify",
    title: "Verify your first action",
    detail: "Receive evidence another system can check independently.",
  },
] as const;

export const HOMEPAGE_BUILDER_DISCOVERY_OPTIONAL_SUMMARY = "Customize integration type (optional)";