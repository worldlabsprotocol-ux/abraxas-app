import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { request } from "@playwright/test";
import { verifyPreviewAccess } from "./verify-preview-access.mjs";
import { isImmutablePreviewOrigin } from "./resolve-hosted-preview.mjs";

const {
  LAUNCHPAD_STAGING_URL: origin,
  VERCEL_PROTECTION_BYPASS: bypass,
  PR1058_EXPECTED_SHA: sha,
  PR1058_ACCEPTANCE_FIXTURE: fixtureJson,
  RUNNER_TEMP: runnerTemp,
} = process.env;

const publicUi = process.env.ACCEPTANCE_SUITE === "public-ui";
if (!bypass || !runnerTemp || (!publicUi && !fixtureJson)) throw new Error("Preview acceptance configuration is missing");
if (!isImmutablePreviewOrigin(origin)) {
  throw new Error("Set the immutable Vercel Preview deployment origin");
}
const fixture = publicUi ? null : JSON.parse(fixtureJson ?? "{}");
if (!publicUi && (!/^[a-z0-9]{20}$/.test(fixture.supabaseProjectRef)
  || fixture.supabaseProjectRef === "bztwutzprwsdrtqdpymf")) {
  throw new Error("An approved isolated Supabase Preview project is required");
}
const client = await request.newContext();
try {
  const identityPath = publicUi ? "/api/public/deployment" : "/api/launchpad/staging/environment";
  const identityUrl = new URL(identityPath, origin).href;
  const matches = identity => publicUi
    ? identity.vercel_env === "preview" && identity.git_commit_sha === sha
    : identity.deployment_environment === "preview" && identity.commit_sha === sha
      && identity.supabase_project_ref === fixture.supabaseProjectRef;
  const result = await verifyPreviewAccess({ client, identityUrl, bypass, matches });
  if (result.code !== "ok") {
    console.error(`Preview access failed: ${result.code}${result.status ? ` (HTTP ${result.status})` : ""}`);
    process.exitCode = 1;
  } else {
    const browserProbe = await request.newContext({ storageState: result.state });
    try {
      const response = await browserProbe.get(identityUrl, { maxRedirects: 0 });
      const identity = response.ok() ? await response.json().catch(() => null) : null;
      if (!identity || !matches(identity)) {
        console.error(`Preview access failed: cookie_probe_identity (HTTP ${response.status()})`);
        process.exitCode = 1;
      } else {
        await writeFile(join(runnerTemp, "pr1058-preview-state.json"), JSON.stringify(result.state),
          { mode: 0o600, flag: "wx" });
        console.log(`Verified Preview identity at ${sha}`);
      }
    } finally {
      await browserProbe.dispose();
    }
  }
} catch {
  // Playwright request errors can contain the request headers.
  console.error("Preview access or deployment identity check failed. No browser tests were run.");
  process.exitCode = 1;
} finally {
  await client.dispose();
}
