import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const command = [
  "--conditions=react-server", "--import", "tsx",
  "scripts/operations/verify-sovereign-authority-store-readiness.ts",
];

const results = new Set([
  "ready", "unexpected_database_or_role", "migration_prerequisites_missing",
  "runtime_privileges_missing", "institutional_authority_missing",
  "institutional_authority_mismatch", "institutional_authority_conflict",
  "institutional_authority_stale", "application_inactive",
  "authority_or_parent_hidden_by_rls", "authority_or_parent_missing",
  "migration_159_relations_absent", "harness_schema_incomplete_or_unprotected",
  "client_privilege_detected", "lock_configuration_unverified",
  "writer_rls_requires_authorized_validation", "institutional_writer_not_selected",
  "pool_unavailable", "preflight_unavailable",
  "elevated_writer_role_denied",
]);

export function runMainPreflight(env, run = spawnSync) {
  let operators;
  try {
    operators = JSON.parse(env.ABRAXAS_MAIN_PREFLIGHT_OPERATOR_IDS ?? "[]");
  } catch {
    return "operator_not_authorized";
  }
  if (env.GITHUB_REPOSITORY !== "worldlabsprotocol-ux/abraxas-app" ||
      env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
      env.GITHUB_REF !== "refs/heads/main" || env.GITHUB_REF_PROTECTED !== "true" ||
      env.GITHUB_RUN_ATTEMPT !== "1" ||
      !Array.isArray(operators) || !operators.every((id) => typeof id === "string" && /^[1-9]\d*$/.test(id)) ||
      !operators.includes(env.GITHUB_ACTOR_ID)) {
    return "operator_not_authorized";
  }
  if (env.ABRAXAS_MAIN_PREFLIGHT_ENABLED !== "true") return "protected_configuration_disabled";

  const {
    ABRAXAS_DATABASE_URL: databaseUrl, ABRAXAS_DB_SERVICE_ROLE_KEY: readKey,
    ABRAXAS_POSTGREST_URL: provisioningUrl, ABRAXAS_MAIN_PREFLIGHT_PG_ENDPOINT: expectedEndpoint,
    ABRAXAS_MAIN_PREFLIGHT_PROVISIONING_ROLE: provisioningRole,
    ABRAXAS_PREFLIGHT_APPLICATION_ID: applicationId, ABRAXAS_PREFLIGHT_PARTNER_ID: partnerId,
    ABRAXAS_PREFLIGHT_EXPECTED_DATABASE: database, ABRAXAS_PREFLIGHT_EXPECTED_ROLE: role,
    ABRAXAS_SOVEREIGN_DATABASE_ID: identity,
  } = env;
  if (![databaseUrl, readKey, provisioningUrl, expectedEndpoint, provisioningRole, applicationId, partnerId, database, role, identity]
    .every((value) => typeof value === "string" && value.trim() && value === value.trim())) {
    return "protected_configuration_missing";
  }
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(applicationId) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(partnerId)) {
    return "approved_sandbox_configuration_invalid";
  }
  try {
    const pg = new URL(databaseUrl);
    const source = new URL(provisioningUrl);
    if (!["postgres:", "postgresql:"].includes(pg.protocol) || !pg.username || !pg.password ||
        !pg.hostname || /^(localhost|127\.|\[|0\.)|\.local$/i.test(pg.hostname) ||
        pg.search || pg.hash || `${pg.hostname}:${pg.port || "5432"}` !== expectedEndpoint ||
        decodeURIComponent(pg.pathname.slice(1)) !== database ||
        source.protocol !== "https:" || source.username || source.password ||
        source.search || source.hash || source.pathname !== "/") {
      return "production_binding_invalid";
    }
    const jwt = readKey.split(".");
    if (jwt.length !== 3 || jwt.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) {
      return "provisioning_credential_not_scoped";
    }
    const claims = JSON.parse(Buffer.from(jwt[1], "base64url").toString("utf8"));
    if (claims.role !== provisioningRole ||
        !/^[a-z][a-z0-9_]{0,62}$/.test(claims.role ?? "") ||
        /^(service_role|postgres|authenticator|anon|authenticated|supabase_.*|pg_.*)$/.test(claims.role)) {
      return "provisioning_credential_not_scoped";
    }
  } catch {
    return "production_binding_invalid";
  }

  try {
    const child = run(process.execPath, command, {
      encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60_000, maxBuffer: 64 * 1024,
      env: {
        SystemRoot: env.SystemRoot,
        PATH: env.PATH,
        ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
        ABRAXAS_PG_SSL: "require",
        ABRAXAS_DATABASE_URL: databaseUrl,
        ABRAXAS_DB_SERVICE_ROLE_KEY: readKey,
        ABRAXAS_POSTGREST_URL: provisioningUrl,
        ABRAXAS_SOVEREIGN_DATABASE_ID: identity,
        ABRAXAS_PREFLIGHT_EXPECTED_DATABASE: database,
        ABRAXAS_PREFLIGHT_EXPECTED_ROLE: role,
        ABRAXAS_PREFLIGHT_APPLICATION_ID: applicationId,
        ABRAXAS_PREFLIGHT_PARTNER_ID: partnerId,
      },
    });
    if (child.error || (child.status !== 0 && child.status !== 2)) return "preflight_unavailable";
    const { result } = JSON.parse(child.stdout);
    return results.has(result) && (result === "ready") === (child.status === 0) ? result : "preflight_unavailable";
  } catch {
    return "preflight_unavailable";
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = runMainPreflight(process.env);
  console.log(JSON.stringify({ result }));
  process.exitCode = result === "ready" ? 0 : 2;
}
