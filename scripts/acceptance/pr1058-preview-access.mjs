import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { request } from "@playwright/test";
import { isImmutablePreviewOrigin } from "./resolve-hosted-preview.mjs";

const {
  LAUNCHPAD_STAGING_URL: origin,
  VERCEL_PROTECTION_BYPASS: bypass,
  PR1058_EXPECTED_SHA: sha,
  PR1058_ACCEPTANCE_FIXTURE: fixtureJson,
  RUNNER_TEMP: runnerTemp,
} = process.env;

if (!bypass || !runnerTemp || !fixtureJson) throw new Error("Preview acceptance configuration is missing");
if (!isImmutablePreviewOrigin(origin)) {
  throw new Error("Set the immutable Vercel deployment origin for PR #1058");
}
const fixture = JSON.parse(fixtureJson);
if (!/^[a-z0-9]{20}$/.test(fixture.supabaseProjectRef)
  || fixture.supabaseProjectRef === "bztwutzprwsdrtqdpymf") {
  throw new Error("An approved isolated Supabase Preview project is required");
}
const client = await request.newContext();
try {
  const response = await client.get(new URL("/api/launchpad/staging/environment", origin).href, {
    maxRedirects: 0,
    headers: { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" },
  });
  if (!response.ok()) throw new Error(`Preview identity check returned HTTP ${response.status()}`);
  const identity = await response.json();
  if (identity.deployment_environment !== "preview" || identity.commit_sha !== sha
      || identity.supabase_project_ref !== fixture.supabaseProjectRef) {
    throw new Error("Preview deployment identity did not match the reviewed target");
  }
  const state = await client.storageState();
  const hostname = new URL(origin).hostname;
  const cookies = state.cookies.filter(cookie =>
    cookie.name === "__vercel_bypass" && cookie.domain === hostname && cookie.httpOnly && cookie.secure);
  if (cookies.length !== 1) throw new Error("Vercel did not provide a secure Preview-host-only bypass cookie");
  await writeFile(join(runnerTemp, "pr1058-preview-state.json"), JSON.stringify({ cookies, origins: [] }),
    { mode: 0o600, flag: "wx" });
  console.log(`Verified Preview identity at ${sha}`);
} catch {
  // Playwright request errors can contain the request headers.
  console.error("Preview access or deployment identity check failed. No browser tests were run.");
  process.exitCode = 1;
} finally {
  await client.dispose();
}
