import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { request } from "@playwright/test";

const {
  LAUNCHPAD_STAGING_URL: rawOrigin,
  VERCEL_PROTECTION_BYPASS: bypass,
  PR1058_EXPECTED_SHA: sha,
  PR1058_ACCEPTANCE_FIXTURE: fixtureJson,
  PR1058_UI_ONLY: uiOnlyRaw,
  RUNNER_TEMP: runnerTemp,
} = process.env;

const uiOnly = uiOnlyRaw === "1" || uiOnlyRaw === "true";
const origin = (rawOrigin ?? "").trim().replace(/\/+$/, "");
const missing = [];
if (!bypass) missing.push("secret:VERCEL_PROTECTION_BYPASS");
if (!runnerTemp) missing.push("runner:RUNNER_TEMP");
if (!origin) missing.push("var:PR1058_PREVIEW_ORIGIN");
if (!sha) missing.push("input:expected_sha");
if (!uiOnly && !fixtureJson) missing.push("var:PR1058_ACCEPTANCE_FIXTURE");
if (missing.length) {
  throw new Error(`Preview acceptance configuration is missing: ${missing.join(", ")}`);
}
if (!/^https:\/\/abraxas(?:-app)?-[a-z0-9]{9}-worldlabsprotocol-uxs-projects\.vercel\.app$/.test(origin)) {
  throw new Error("Set the immutable Vercel deployment origin for PR #1058");
}

let fixture = null;
if (!uiOnly) {
  fixture = JSON.parse(fixtureJson);
  if (!/^[a-z0-9]{20}$/.test(fixture.supabaseProjectRef)
    || fixture.supabaseProjectRef === "bztwutzprwsdrtqdpymf") {
    throw new Error("An approved isolated Supabase Preview project is required");
  }
}

const identityUrl = new URL("/api/launchpad/staging/environment", origin).href;
const bypassHeader = { "x-vercel-protection-bypass": bypass };

function parseSetCookieHeaders(response) {
  // Playwright APIResponse.headers() is a plain object; headersArray() preserves duplicates.
  if (typeof response.headersArray === "function") {
    return response.headersArray()
      .filter((header) => header.name.toLowerCase() === "set-cookie")
      .map((header) => header.value)
      .filter(Boolean);
  }
  const joined = response.headers?.()["set-cookie"] ?? "";
  return String(joined)
    .split(/,(?=\s*[^;=]+=)/)
    .map((value) => value.trim())
    .filter(Boolean);
}

function cookieFromSetCookie(setCookie, hostname) {
  const [pair, ...attrs] = setCookie.split(";").map((part) => part.trim());
  const eq = pair.indexOf("=");
  if (eq <= 0) return null;
  const name = pair.slice(0, eq);
  const value = pair.slice(eq + 1);
  if (name !== "__vercel_bypass" && name !== "_vercel_jwt") return null;
  const attrMap = Object.fromEntries(
    attrs.map((attr) => {
      const i = attr.indexOf("=");
      return i === -1 ? [attr.toLowerCase(), "true"] : [attr.slice(0, i).toLowerCase(), attr.slice(i + 1)];
    }),
  );
  return {
    name,
    value,
    domain: hostname,
    path: attrMap.path || "/",
    httpOnly: Object.prototype.hasOwnProperty.call(attrMap, "httponly"),
    secure: Object.prototype.hasOwnProperty.call(attrMap, "secure") || true,
    sameSite: (attrMap.samesite || "Lax"),
    expires: attrMap.expires ? Date.parse(attrMap.expires) / 1000 : undefined,
  };
}

const client = await request.newContext();
try {
  // Node probes must not request the Set-Cookie redirect. Send the bypass header only.
  const identityResponse = await client.get(identityUrl, {
    maxRedirects: 0,
    headers: bypassHeader,
  });
  if (!identityResponse.ok()) {
    throw new Error(`Preview identity check returned HTTP ${identityResponse.status()}`);
  }
  const identity = await identityResponse.json();
  if (identity.deployment_environment !== "preview" || identity.commit_sha !== sha) {
    throw new Error(
      `Preview deployment identity did not match the reviewed target (env=${identity.deployment_environment} sha=${identity.commit_sha})`,
    );
  }
  if (fixture && identity.supabase_project_ref !== fixture.supabaseProjectRef) {
    throw new Error("Preview deployment identity did not match the reviewed target");
  }

  // Seed a host-only bypass cookie for Playwright browser tests.
  const seed = await client.get(identityUrl, {
    maxRedirects: 0,
    headers: {
      ...bypassHeader,
      "x-vercel-set-bypass-cookie": "true",
    },
  });
  const hostname = new URL(origin).hostname;
  const seeded = parseSetCookieHeaders(seed)
    .map((value) => cookieFromSetCookie(value, hostname))
    .filter(Boolean);
  if (seeded.length !== 1) {
    // Fallback: some Vercel projects mint the cookie into the Playwright jar on a followed request.
    const follow = await request.newContext({
      extraHTTPHeaders: {
        ...bypassHeader,
        "x-vercel-set-bypass-cookie": "true",
      },
    });
    try {
      const followed = await follow.get(identityUrl, { maxRedirects: 5 });
      if (!followed.ok()) {
        throw new Error(`Preview bypass cookie seed returned HTTP ${followed.status()}`);
      }
      const state = await follow.storageState();
      const cookies = state.cookies.filter((cookie) =>
        (cookie.name === "__vercel_bypass" || cookie.name === "_vercel_jwt")
        && cookie.domain === hostname
        && cookie.httpOnly
        && cookie.secure);
      if (cookies.length !== 1) {
        throw new Error("Vercel did not provide a secure Preview-host-only bypass cookie");
      }
      await writeFile(join(runnerTemp, "pr1058-preview-state.json"), JSON.stringify({ cookies, origins: [] }),
        { mode: 0o600, flag: "wx" });
    } finally {
      await follow.dispose();
    }
  } else {
    await writeFile(
      join(runnerTemp, "pr1058-preview-state.json"),
      JSON.stringify({ cookies: seeded, origins: [] }),
      { mode: 0o600, flag: "wx" },
    );
  }
  console.log(`Verified Preview identity at ${sha}${uiOnly ? " (UI-only)" : ""}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Preview access or deployment identity check failed. No browser tests were run.");
  process.exitCode = 1;
} finally {
  await client.dispose();
}
