import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { runMainPreflight } from "./run-main-institutional-preflight.mjs";

const fixtureJwt = (role) => ["fixture", Buffer.from(JSON.stringify({ role })).toString("base64url"), "signature"].join(".");
const env = {
  GITHUB_REPOSITORY: "worldlabsprotocol-ux/abraxas-app",
  GITHUB_EVENT_NAME: "workflow_dispatch",
  GITHUB_REF: "refs/heads/main",
  GITHUB_REF_PROTECTED: "true",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_ACTOR_ID: "12",
  ABRAXAS_MAIN_PREFLIGHT_OPERATOR_IDS: '["12","34"]',
  ABRAXAS_MAIN_PREFLIGHT_ENABLED: "true",
  ABRAXAS_DATABASE_URL: "postgresql://writer:fixture@db.example.test/fixture",
  ABRAXAS_MAIN_PREFLIGHT_PG_ENDPOINT: "db.example.test:5432",
  ABRAXAS_MAIN_PREFLIGHT_PROVISIONING_ROLE: "fixture_reader",
  ABRAXAS_DB_SERVICE_ROLE_KEY: fixtureJwt("fixture_reader"),
  ABRAXAS_POSTGREST_URL: "https://provisioning.example.test",
  ABRAXAS_PREFLIGHT_EXPECTED_DATABASE: "fixture",
  ABRAXAS_PREFLIGHT_EXPECTED_ROLE: "writer",
  ABRAXAS_PREFLIGHT_APPLICATION_ID: "a0000000-0000-4000-a000-000000000001",
  ABRAXAS_PREFLIGHT_PARTNER_ID: "fixture-partner",
  ABRAXAS_SOVEREIGN_DATABASE_ID: "fixture-institutional",
};

test("only authorized manual main dispatches can get to the command", () => {
  for (const override of [
    { GITHUB_ACTOR_ID: "56" }, { GITHUB_REF: "refs/heads/other" }, { GITHUB_REF_PROTECTED: "false" },
    { GITHUB_REPOSITORY: "other/fork" }, { GITHUB_EVENT_NAME: "push" }, { GITHUB_RUN_ATTEMPT: "2" },
    { ABRAXAS_MAIN_PREFLIGHT_OPERATOR_IDS: '"123"' }, { ABRAXAS_MAIN_PREFLIGHT_OPERATOR_IDS: "[12]" },
  ]) {
    assert.equal(runMainPreflight({ ...env, ...override }, () => assert.fail("spawned")), "operator_not_authorized");
  }
});

test("disabled environment, missing secrets and malformed sandbox fail closed", () => {
  for (const [override, result] of [
    [{ ABRAXAS_MAIN_PREFLIGHT_ENABLED: "" }, "protected_configuration_disabled"],
    [{ ABRAXAS_DATABASE_URL: "" }, "protected_configuration_missing"],
    [{ ABRAXAS_DB_SERVICE_ROLE_KEY: "" }, "protected_configuration_missing"],
    [{ ABRAXAS_MAIN_PREFLIGHT_PROVISIONING_ROLE: "" }, "protected_configuration_missing"],
    [{ ABRAXAS_PREFLIGHT_PARTNER_ID: "wrong; command" }, "approved_sandbox_configuration_invalid"],
    [{ ABRAXAS_PREFLIGHT_APPLICATION_ID: "not-a-uuid" }, "approved_sandbox_configuration_invalid"],
    [{ ABRAXAS_MAIN_PREFLIGHT_PG_ENDPOINT: "other.example.test:5432" }, "production_binding_invalid"],
    [{ ABRAXAS_PREFLIGHT_EXPECTED_DATABASE: "wrong" }, "production_binding_invalid"],
    [{ ABRAXAS_DATABASE_URL: env.ABRAXAS_DATABASE_URL + "?sslmode=disable" }, "production_binding_invalid"],
    [{ ABRAXAS_DB_SERVICE_ROLE_KEY: fixtureJwt("service_role"), ABRAXAS_MAIN_PREFLIGHT_PROVISIONING_ROLE: "service_role" },
      "provisioning_credential_not_scoped"],
  ]) {
    assert.equal(runMainPreflight({ ...env, ...override }, () => assert.fail("spawned")), result);
  }
});

test("only the fixed read-only command runs and raw output is discarded", () => {
  const result = runMainPreflight({ ...env, NODE_OPTIONS: "--bad", GITHUB_TOKEN: "private" }, (exe, argv, options) => {
    assert.equal(exe, process.execPath);
    assert.deepEqual(argv, ["--conditions=react-server", "--import", "tsx", "scripts/operations/verify-sovereign-authority-store-readiness.ts"]);
    assert.equal(options.env.NODE_OPTIONS, undefined);
    assert.equal(options.env.GITHUB_TOKEN, undefined);
    assert.equal(options.env.ABRAXAS_PG_SSL, "require");
    return { status: 0, stdout: '{"result":"ready","identity":"private database details"}', stderr: "private secret" };
  });
  assert.equal(result, "ready");
  assert.equal(runMainPreflight(env, () => ({ status: 2, stdout: '{"result":"migration_159_relations_absent"}' })),
    "migration_159_relations_absent");
  assert.equal(runMainPreflight(env, () => ({ status: 2, stdout: '{"result":"private secret"}' })), "preflight_unavailable");
  assert.equal(runMainPreflight(env, () => ({ status: 2, stdout: '{"result":"ready"}' })), "preflight_unavailable");
  assert.equal(runMainPreflight(env, () => { throw Error("private secret"); }), "preflight_unavailable");
});

test("the workflow requires the protected environment and serializes dispatches", () => {
  const workflow = parse(readFileSync(new URL("../../.github/workflows/main-institutional-preflight.yml", import.meta.url), "utf8"));
  assert.deepEqual(workflow.on, { workflow_dispatch: null });
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.deepEqual(workflow.concurrency, { group: "main-institutional-writer-preflight", "cancel-in-progress": false });
  assert.equal(workflow.jobs.preflight.environment, "production-institutional-readonly");
  assert.match(workflow.jobs.preflight.if, /github\.ref_protected/);
  assert.match(workflow.jobs.preflight.if, /github\.actor_id/);
  assert.match(workflow.jobs.preflight.if, /github\.run_attempt/);
  assert.equal(workflow.jobs.preflight.steps.at(-1).run, "node scripts/operations/run-main-institutional-preflight.mjs");
  assert.ok(!JSON.stringify(workflow.jobs.preflight.steps.slice(0, -1)).includes("secrets."));
});
