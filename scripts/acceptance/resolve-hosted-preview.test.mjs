import assert from "node:assert/strict";
import test from "node:test";
import { expectedCandidateSha, isImmutablePreviewOrigin, resolveHostedPreview } from "./resolve-hosted-preview.mjs";

const repository = "worldlabsprotocol-ux/abraxas-app";
const sha = "a".repeat(40);
const origin = "https://abraxas-a1b2c3d4e-worldlabsprotocol-uxs-projects.vercel.app";
const creator = { login: "vercel[bot]" };
const pr = {
  state: "open",
  base: { ref: "main", repo: { full_name: repository } },
  head: { repo: { full_name: repository }, sha },
};
const deployment = { id: 42, sha, environment: "Preview", production_environment: false, creator };
const status = { state: "success", creator, environment_url: origin };
const resolve = (options = {}, responses = {}) => resolveHostedPreview({
  prNumber: "1058", actorId: "123", operatorIds: '["123"]',
  get: async path => {
    if (path === "pulls/1058") return responses.pr ?? pr;
    if (path.startsWith(`deployments?sha=${sha}&`)) return [responses.deployment ?? deployment];
    if (path === "deployments/42/statuses?per_page=1") return [responses.status ?? status];
    throw new Error("Unexpected lookup");
  },
  ...options,
});

test("discovers the successful Vercel Preview for the exact PR head", async () => {
  assert.deepEqual(await resolve(), { sha, origin });
});

test("rejects unauthorized actors before any request", async () => {
  const get = () => assert.fail("must not query GitHub");
  for (const operatorIds of ["", '"123"', '["1234"]', "[123]"]) {
    await assert.rejects(resolve({ operatorIds, get }), /approved operator/);
  }
});

test("rejects nonnumeric input and fork or closed PRs", async () => {
  await assert.rejects(resolve({ prNumber: "1058?x=1" }), /valid pull request/);
  await assert.rejects(resolve({}, { pr: { ...pr, state: "closed" } }), /same-repository/);
  await assert.rejects(resolve({}, { pr: { ...pr, head: { ...pr.head, repo: { full_name: "fork/abraxas-app" } } } }), /same-repository/);
});

test("rejects stale, production, and impersonated deployment records", async () => {
  for (const change of [{ production_environment: true }, { sha: "b".repeat(40) }, { creator: { login: "someone" } }]) {
    await assert.rejects(resolve({}, { deployment: { ...deployment, ...change } }), /No successful immutable/);
  }
});

test("rejects pending status and statuses from another publisher", async () => {
  for (const change of [{ state: "pending" }, { creator: { login: "someone" } }]) {
    await assert.rejects(resolve({}, { status: { ...status, ...change } }), /No successful immutable/);
  }
});

test("rejects branch aliases, foreign origins, and URL extras", async () => {
  for (const value of [
    "https://abraxas-git-main-worldlabsprotocol-uxs-projects.vercel.app",
    "https://abraxas-a1b2c3d4e-other-team.vercel.app", origin + "/", origin + "?a=b", origin + "\n",
  ]) {
    assert.equal(isImmutablePreviewOrigin(value), false);
    await assert.rejects(resolve({}, { status: { ...status, environment_url: value } }), /No successful immutable/);
  }
});

test("rejects a changed UI head before looking up deployments", async () => {
  await assert.rejects(resolve({ expectedSha: "b".repeat(40), get: async path => {
    assert.equal(path, "pulls/1058");
    return pr;
  } }), /approved UI candidate SHA/);
  assert.deepEqual(await resolve({ expectedSha: sha }), { sha, origin });
});

test("dispatch pins public UI to the exact approved #1070 commit and rejects other PRs", () => {
  assert.equal(expectedCandidateSha("public-ui", "1070"), "c4dc0ed6d521626f2db6f70ec79d33096b08d0ed");
  assert.equal(expectedCandidateSha("public-ui", "1066"), "09110561f1b61a06ec190c01b9a22256be38f1da");
  assert.throws(() => expectedCandidateSha("public-ui", "1058"), /candidate pinned on MAIN/);
  assert.equal(expectedCandidateSha("receipt", "1058"), undefined);
});
