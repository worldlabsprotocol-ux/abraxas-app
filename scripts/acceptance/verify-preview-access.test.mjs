import assert from "node:assert/strict";
import test from "node:test";
import { verifyPreviewAccess } from "./verify-preview-access.mjs";

const hostname = "abraxas-gik65nlz2-worldlabsprotocol-uxs-projects.vercel.app";
const identityUrl = `https://${hostname}/api/public/deployment`;
const cookie = { name: "_vercel_jwt", domain: hostname, secure: true, httpOnly: true };
const response = (status, identity) => ({
  status: () => status,
  ok: () => status === 200,
  json: async () => identity,
});

async function probe(responses, cookies = [cookie]) {
  const calls = [];
  const client = {
    get: async (url, options) => {
      assert.equal(url, identityUrl);
      assert.equal(options.maxRedirects, 0);
      calls.push(options.headers);
      return responses.shift();
    },
    storageState: async () => ({ cookies, origins: [{ ignored: true }] }),
  };
  const result = await verifyPreviewAccess({
    client, identityUrl, bypass: "test-only", matches: identity => identity.sha === "expected",
  });
  return { calls, result };
}

test("accepts the cookie-seeding redirect after verifying the exact deployment", async () => {
  const { calls, result } = await probe([response(200, { sha: "expected" }), response(307)]);
  assert.equal(calls[0]["x-vercel-set-bypass-cookie"], undefined);
  assert.equal(calls[1]["x-vercel-set-bypass-cookie"], "true");
  assert.deepEqual(result, { code: "ok", state: { cookies: [cookie], origins: [] } });
});

test("distinguishes a denied header probe from a mismatched deployment", async () => {
  const denied = await probe([response(302)]);
  assert.deepEqual(denied.result, { code: "header_probe_http", status: 302 });
  const mismatch = await probe([response(200, { sha: "wrong" })]);
  assert.deepEqual(mismatch.result, { code: "deployment_identity_mismatch" });
  assert.equal(mismatch.calls.length, 1);
});

test("rejects a cookie for another origin or a cookie without both security flags", async () => {
  for (const change of [{ domain: `.${hostname}` }, { httpOnly: false }, { secure: false }]) {
    const { result } = await probe([response(200, { sha: "expected" }), response(307)], [{ ...cookie, ...change }]);
    assert.deepEqual(result, { code: "secure_host_cookie_missing" });
  }
});
