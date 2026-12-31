import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

if (!process.env.RUNNER_TEMP) throw new Error("PR #1058 acceptance requires the hosted runner");

export default defineConfig({
  ...base,
  use: {
    ...base.use,
    extraHTTPHeaders: {},
    storageState: join(process.env.RUNNER_TEMP, "pr1058-preview-state.json"),
  },
});
