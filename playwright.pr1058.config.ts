import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

if (!process.env.RUNNER_TEMP) throw new Error("PR #1058 acceptance requires the hosted runner");

const bypass = process.env.VERCEL_PROTECTION_BYPASS?.trim();

export default defineConfig({
  ...base,
  use: {
    ...base.use,
    // Keep the approved header on every request; storage state carries the host-only cookie.
    extraHTTPHeaders: bypass
      ? { "x-vercel-protection-bypass": bypass }
      : {},
    storageState: join(process.env.RUNNER_TEMP, "pr1058-preview-state.json"),
  },
});
