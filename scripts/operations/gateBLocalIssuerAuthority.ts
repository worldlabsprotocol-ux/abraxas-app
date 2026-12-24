// Gate B local issuer-authority probe + bootstrap (operator-only). Not imported by app routes.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { publicEd25519JwkFingerprint } from "@abraxas/independent-verifier";
import { DECISION_RECEIPT_SCHEMA_VERSION } from "@/lib/decisionReceipts/types";
import {
  generateTestSigningKeyPair,
  type ReceiptSigningKeyPair,
} from "@/lib/decisionReceipts/signing";
import { publicReceiptJwkFingerprint } from "@/lib/decisionReceipts/verificationKeyLifecycle/fingerprint";
import { loadReceiptVerificationRegistry } from "@/lib/decisionReceipts/verificationKeyLifecycle/registry";
import { resolveReceiptKeyRuntimeEnvironment } from "@/lib/decisionReceipts/verificationKeyLifecycle/environment";
import { RECEIPT_VERIFICATION_REGISTRY_ENV } from "@/lib/decisionReceipts/verificationKeyLifecycle/contract";
import { GOVERNANCE_OPERATOR_PG_URL_ENV } from "@/lib/persistence/boundary/governanceOperatorPg.runtime";
import { installDisposableGovernanceTrustPin } from "@/lib/persistence/boundary/issuerAuthority/governanceTrustCeremony";
import { loadIssuerAuthorityState } from "@/lib/persistence/boundary/issuerAuthority/buildFromRegistry";
import {
  applyIssuerAuthorityChangeAuthorization,
  describeConfiguredIssuerAuthority,
  readConfiguredIssuerAnchor,
  readCurrentIssuerAuthorityRow,
  resolveIssuerAuthorityRegistryContinuity,
  signIssuerAuthorityChangeAuthorization,
  INITIAL_ISSUER_REGISTRY_VERSION,
} from "@/lib/persistence/boundary/issuerAuthority/registryContinuity";
import {
  classifyGovernanceAction,
  signAuthorityGovernanceApproval,
} from "@/lib/persistence/boundary/issuerAuthority/governanceApproval";
import { readEstablishedGovernancePin } from "@/lib/persistence/boundary/issuerAuthority/governanceTrustPin";
import { buildTrustAnchorBundleV1 } from "@/lib/persistence/boundary/trustDistribution/buildTrustAnchorBundle";
import { resolveSovereignStagingDatabaseUrl } from "@/lib/persistence/boundary/sovereignStagingPg.runtime";
import { validateEd25519PrivateJwk } from "@/lib/sovereignRuntime/sovereignActivationPolicy";
import { isPublicProductProduction } from "@/lib/product/publicOrigin";

export const GATE_B_LOCAL_BOOTSTRAP_APPROVAL_ENV = "ABRAXAS_GATE_B_LOCAL_ISSUER_BOOTSTRAP_APPROVED" as const;
export const DEFAULT_LOCAL_ANCHOR_KEY_ID = "gate-b-local-issuer-anchor";
export const DEFAULT_LOCAL_STATUS_SIGNER_KEY_ID = "gate-b-local-status-signer";

const OK = !false as const;

function publicJwkFromPrivate(privateJwk: JsonWebKey): JsonWebKey {
  return { kty: privateJwk.kty, crv: privateJwk.crv, x: privateJwk.x };
}

function receiptSigningKeyIdFromEnv(env: Record<string, string | undefined>): string {
  return env.ABRAXAS_SIGNING_KEY_ID?.trim() || "abraxas-primary";
}

function loadReceiptSigningKeyFromEnv(
  env: Record<string, string | undefined>,
): ReceiptSigningKeyPair | null {
  const signingKeyJson = env.ABRAXAS_SIGNING_KEY;
  if (!signingKeyJson) return null;
  try {
    const privateKeyJwk = JSON.parse(signingKeyJson) as JsonWebKey;
    const publicKeyJson = env.ABRAXAS_PUBLIC_KEY;
    const publicKeyJwk = publicKeyJson
      ? (JSON.parse(publicKeyJson) as JsonWebKey)
      : { kty: privateKeyJwk.kty, crv: privateKeyJwk.crv, x: privateKeyJwk.x };
    return {
      signingKeyId: receiptSigningKeyIdFromEnv(env),
      privateKeyJwk,
      publicKeyJwk,
    };
  } catch {
    return null;
  }
}

export function redactedDatabaseHost(databaseUrl: string | null | undefined): string | null {
  if (!databaseUrl?.trim()) return null;
  try {
    return new URL(databaseUrl.replace(/^postgres(ql)?:/i, "http:")).hostname;
  } catch {
    return "(unparseable)";
  }
}

/** Minimal dotenv merge — does not override existing target values (matches dotenv default). */
export function mergeDotenvFile(
  target: Record<string, string | undefined>,
  filePath: string,
): { loaded: boolean; path: string; appliedFromFile: string[] } {
  const appliedFromFile: string[] = [];
  if (!existsSync(filePath)) return { loaded: false, path: filePath, appliedFromFile };
  const content = readFileSync(filePath, "utf8");
  for (const rawLine of content.split("\n")) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) continue;
    if (target[key] !== undefined && target[key] !== "") continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    target[key] = value;
    appliedFromFile.push(key);
  }
  return { loaded: OK, path: filePath, appliedFromFile };
}

/**
 * Operator CLI only: merge dotenv into a local env bag and hydrate process.env for keys
 * still unset or empty, so registry helpers that read process.env (implicit receipt key)
 * match the merged file.
 */
export function loadOperatorProcessEnv(input?: {
  dotenvPath?: string;
}): { env: Record<string, string | undefined>; dotenv: { loaded: boolean; path: string } } {
  const env: Record<string, string | undefined> = { ...process.env };
  const path = input?.dotenvPath?.trim()
    || process.env.DOTENV_CONFIG_PATH?.trim()
    || ".env.local";
  const dotenv = mergeDotenvFile(env, path);
  for (const key of dotenv.appliedFromFile) {
    const value = env[key];
    if (value === undefined) continue;
    const current = process.env[key];
    if (current === undefined || current === "") {
      process.env[key] = value;
    }
  }
  return { env, dotenv: { loaded: dotenv.loaded, path: dotenv.path } };
}

function anchorPrivatePresent(env: Record<string, string | undefined>): boolean {
  return validateEd25519PrivateJwk(env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK);
}

function statusSignerProbe(env: Record<string, string | undefined>): {
  key_id_present: boolean;
  public_jwk_present: boolean;
  private_jwk_present: boolean;
} {
  return {
    key_id_present: Boolean(env.ABRAXAS_STATUS_SIGNER_KEY_ID?.trim()),
    public_jwk_present: Boolean(env.ABRAXAS_STATUS_SIGNER_PUBLIC_JWK?.trim()),
    private_jwk_present: validateEd25519PrivateJwk(env.ABRAXAS_STATUS_SIGNER_PRIVATE_JWK),
  };
}

export type IssuerAuthorityReadinessReport = {
  ok: boolean;
  reason_codes: string[];
  receipt_runtime_environment: "sandbox" | "production";
  sovereign_env_class: string | null;
  database_host: string | null;
  governance_operator_host: string | null;
  anchor: {
    key_id_present: boolean;
    public_jwk_valid: boolean;
    private_jwk_valid: boolean;
    public_fingerprint: string | null;
  };
  status_signer: ReturnType<typeof statusSignerProbe>;
  receipt_signing_key: {
    present: boolean;
    key_id: string;
    public_fingerprint: string | null;
    registry_aligned: boolean | null;
  };
  receipt_verification_registry: {
    loads: boolean;
    reason: string | null;
    explicit_registry_env_present: boolean;
  };
  governance_pin: {
    readable: boolean;
    reason: string | null;
    governance_key_fingerprint: string | null;
  };
  issuer_authority_continuity: {
    current_row: {
      registry_version: number;
      authority_state_digest: string;
    } | null;
    digest_for_configured_env: string | null;
    resolve_ok: boolean;
    continuity_reason: string | null;
    reusable_existing_row: boolean;
  };
  dotenv: { loaded: boolean; path: string };
};

export async function probeLocalIssuerAuthorityReadiness(
  env: Record<string, string | undefined>,
  dotenvMeta: { loaded: boolean; path: string },
): Promise<IssuerAuthorityReadinessReport> {
  const reason_codes: string[] = [];
  const runtimeEnvironment = resolveReceiptKeyRuntimeEnvironment(env);

  const anchorConfigured = readConfiguredIssuerAnchor(env);
  const anchorPrivateOk = anchorPrivatePresent(env);
  const anchorFingerprint = anchorConfigured.ok
    ? publicEd25519JwkFingerprint(anchorConfigured.anchorPublicJwk)
    : null;

  if (!anchorConfigured.ok) reason_codes.push(anchorConfigured.reason);
  if (!anchorPrivateOk) reason_codes.push("authoritative_trust_anchor_unavailable");

  const status = statusSignerProbe(env);
  if (!status.key_id_present || !status.public_jwk_present) {
    reason_codes.push("status_signer_unconfigured");
  }
  if (!status.private_jwk_present) {
    reason_codes.push("status_signer_private_unavailable");
  }

  const signing = loadReceiptSigningKeyFromEnv(env);
  const signingFingerprint = signing
    ? publicReceiptJwkFingerprint(signing.publicKeyJwk as { kty: "OKP"; crv: "Ed25519"; x: string })
    : null;
  if (!signing) reason_codes.push("receipt_signing_unavailable");

  const registryLoads = loadReceiptVerificationRegistry(env);
  if (!registryLoads.ok) reason_codes.push(registryLoads.reason);
  let registryAligned: boolean | null = null;
  if (signing && registryLoads.ok) {
    const listed = registryLoads.keys.find((k) => k.key_id === signing.signingKeyId);
    registryAligned = Boolean(listed && listed.fingerprint === signingFingerprint && listed.status === "active");
    if (!registryAligned) reason_codes.push("receipt_registry_signing_key_mismatch");
  }

  const described = anchorConfigured.ok
    ? describeConfiguredIssuerAuthority({ env, anchorKeyId: anchorConfigured.anchorKeyId })
    : null;
  if (described && !described.ok) reason_codes.push(described.reason);

  const governancePin = described?.ok
    ? await readEstablishedGovernancePin({ env, environment: described.environment })
    : null;
  if (governancePin && !governancePin.ok) reason_codes.push(governancePin.reason);

  const continuityRow = described?.ok
    ? await readCurrentIssuerAuthorityRow({ env, environment: described.environment })
    : null;
  if (continuityRow && !continuityRow.ok) reason_codes.push(continuityRow.reason);

  let continuityResolve: Awaited<ReturnType<typeof resolveIssuerAuthorityRegistryContinuity>> | null = null;
  if (anchorConfigured.ok) {
    continuityResolve = await resolveIssuerAuthorityRegistryContinuity({
      env,
      anchorKeyId: anchorConfigured.anchorKeyId,
    });
    if (!continuityResolve.ok) {
      reason_codes.push(continuityResolve.reason);
    }
  }

  const reusable = Boolean(
    continuityResolve?.ok
    && described?.ok
    && continuityRow?.ok
    && continuityRow.row
    && continuityRow.row.authorityStateDigest === described.authorityStateDigest,
  );

  const stagingUrl = resolveSovereignStagingDatabaseUrl(env);
  const governanceUrl = env[GOVERNANCE_OPERATOR_PG_URL_ENV]?.trim() ?? null;

  const uniqueReasons = [...new Set(reason_codes)];
  const ok = uniqueReasons.length === 0 && reusable;

  return {
    ok,
    reason_codes: uniqueReasons,
    receipt_runtime_environment: runtimeEnvironment,
    sovereign_env_class: env.ABRAXAS_SOVEREIGN_ENV_CLASS?.trim() ?? null,
    database_host: redactedDatabaseHost(stagingUrl),
    governance_operator_host: redactedDatabaseHost(governanceUrl),
    anchor: {
      key_id_present: Boolean(env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID?.trim()),
      public_jwk_valid: anchorConfigured.ok,
      private_jwk_valid: anchorPrivateOk,
      public_fingerprint: anchorFingerprint,
    },
    status_signer: status,
    receipt_signing_key: {
      present: Boolean(signing),
      key_id: signing?.signingKeyId ?? receiptSigningKeyIdFromEnv(env),
      public_fingerprint: signingFingerprint,
      registry_aligned: registryAligned,
    },
    receipt_verification_registry: {
      loads: registryLoads.ok,
      reason: registryLoads.ok ? null : registryLoads.reason,
      explicit_registry_env_present: Boolean(env[RECEIPT_VERIFICATION_REGISTRY_ENV]?.trim()),
    },
    governance_pin: {
      readable: Boolean(governancePin?.ok),
      reason: governancePin?.ok ? null : governancePin?.reason ?? "governance_pin_not_checked",
      governance_key_fingerprint: governancePin?.ok ? governancePin.fingerprint : null,
    },
    issuer_authority_continuity: {
      current_row: continuityRow?.ok && continuityRow.row
        ? {
            registry_version: continuityRow.row.registryVersion,
            authority_state_digest: continuityRow.row.authorityStateDigest,
          }
        : null,
      digest_for_configured_env: described?.ok ? described.authorityStateDigest : null,
      resolve_ok: Boolean(continuityResolve?.ok),
      continuity_reason: continuityResolve && !continuityResolve.ok ? continuityResolve.reason : null,
      reusable_existing_row: reusable,
    },
    dotenv: dotenvMeta,
  };
}

export function gateBLocalBootstrapMisuseReason(env: Record<string, string | undefined>): string | null {
  if (isPublicProductProduction(env)) {
    return "gate_b_bootstrap_forbidden_production_runtime";
  }
  if (env.VERCEL === "1" && env.VERCEL_ENV === "production") {
    return "gate_b_bootstrap_forbidden_vercel_production_deployment";
  }
  return null;
}

export function buildReceiptVerificationRegistryJson(
  receiptKey: ReceiptSigningKeyPair,
  environment: "sandbox" | "production",
): string {
  const pub = receiptKey.publicKeyJwk;
  return JSON.stringify([
    {
      key_id: receiptKey.signingKeyId,
      environment,
      status: "active",
      public_jwk: pub,
      fingerprint: publicReceiptJwkFingerprint(pub as { kty: "OKP"; crv: "Ed25519"; x: string }),
      issued_at: "2020-01-01T00:00:00.000Z",
      not_before: "2020-01-01T00:00:00.000Z",
      expires_at: null,
      schema_versions: [DECISION_RECEIPT_SCHEMA_VERSION],
      reason_class: "active",
      allow_historical_verification: false,
      historical_verify_until: null,
    },
  ]);
}

function resolveOrGenerateKey(
  label: string,
  env: Record<string, string | undefined>,
  envPrivateKey: string | undefined,
  envPublicKey: string | undefined,
  envKeyId: string | undefined,
  defaultKeyId: string,
): ReceiptSigningKeyPair {
  if (validateEd25519PrivateJwk(envPrivateKey)) {
    const privateKeyJwk = JSON.parse(envPrivateKey!.trim()) as JsonWebKey;
    const publicKeyJwk = envPublicKey?.trim()
      ? (JSON.parse(envPublicKey) as JsonWebKey)
      : { kty: privateKeyJwk.kty, crv: privateKeyJwk.crv, x: privateKeyJwk.x };
    return {
      signingKeyId: envKeyId?.trim() || defaultKeyId,
      privateKeyJwk,
      publicKeyJwk,
    };
  }
  const generated = generateTestSigningKeyPair(label);
  return { ...generated, signingKeyId: defaultKeyId };
}

export type GateBBootstrapPlan = {
  mode: "dry_run" | "apply";
  allowed: boolean;
  refusal_reason: string | null;
  misuse_reason: string | null;
  steps: string[];
  env_var_names: string[];
  public_fingerprints: Record<string, string | null>;
  registry_json_preview_key_id: string | null;
  independent_verifier_pin: ReturnType<typeof buildTrustAnchorBundleV1> | null;
  output_dir: string | null;
};

export function planGateBLocalIssuerBootstrap(input: {
  env: Record<string, string | undefined>;
  outputDir?: string | null;
  apply: boolean;
}): GateBBootstrapPlan {
  const misuse = gateBLocalBootstrapMisuseReason(input.env);
  const approval = input.env[GATE_B_LOCAL_BOOTSTRAP_APPROVAL_ENV]?.trim() === "1";
  const governanceUrl = input.env[GOVERNANCE_OPERATOR_PG_URL_ENV]?.trim();
  const signing = loadReceiptSigningKeyFromEnv(input.env) ?? generateTestSigningKeyPair("gate-b-local-receipt");
  const runtimeEnvironment = resolveReceiptKeyRuntimeEnvironment(input.env);

  const anchor = resolveOrGenerateKey(
    "gate-b-local-anchor",
    input.env,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PUBLIC_JWK,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID,
    DEFAULT_LOCAL_ANCHOR_KEY_ID,
  );
  const status = resolveOrGenerateKey(
    "gate-b-local-status",
    input.env,
    input.env.ABRAXAS_STATUS_SIGNER_PRIVATE_JWK,
    input.env.ABRAXAS_STATUS_SIGNER_PUBLIC_JWK,
    input.env.ABRAXAS_STATUS_SIGNER_KEY_ID,
    DEFAULT_LOCAL_STATUS_SIGNER_KEY_ID,
  );
  const governance = resolveOrGenerateKey(
    "gate-b-local-governance",
    input.env,
    input.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_PRIVATE_JWK,
    input.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_PUBLIC_JWK,
    input.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_KEY_ID,
    "gate-b-local-governance",
  );

  const verifierPin = buildTrustAnchorBundleV1({
    anchorKeyId: anchor.signingKeyId,
    anchorPublicJwk: anchor.publicKeyJwk,
    environment: runtimeEnvironment,
    minimumRegistryVersionHint: INITIAL_ISSUER_REGISTRY_VERSION,
  });

  const envNames = [
    "ABRAXAS_SIGNING_KEY",
    "ABRAXAS_SIGNING_KEY_ID",
    "ABRAXAS_PUBLIC_KEY",
    RECEIPT_VERIFICATION_REGISTRY_ENV,
    "ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID",
    "ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PUBLIC_JWK",
    "ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK",
    "ABRAXAS_STATUS_SIGNER_KEY_ID",
    "ABRAXAS_STATUS_SIGNER_PUBLIC_JWK",
    "ABRAXAS_STATUS_SIGNER_PRIVATE_JWK",
    GOVERNANCE_OPERATOR_PG_URL_ENV,
    "ABRAXAS_DATABASE_URL",
    "ABRAXAS_SOVEREIGN_ENV_CLASS",
    GATE_B_LOCAL_BOOTSTRAP_APPROVAL_ENV,
  ];

  const steps = [
    "Keep wallet authorization evidence — rerun partner_flow:evaluate with the same challenge after issuer env is ready.",
    "Set receipt signing keys (ABRAXAS_SIGNING_KEY / ABRAXAS_SIGNING_KEY_ID) — anchor keys are separate from receipt signing.",
    `${RECEIPT_VERIFICATION_REGISTRY_ENV} is optional when ABRAXAS_SIGNING_KEY, ABRAXAS_SIGNING_KEY_ID, and ABRAXAS_PUBLIC_KEY are already set (registry loads implicit active key); set explicit registry when fingerprints must be pinned in env.`,
    "Set issuer anchor + status signer env vars (never substitute ABRAXAS_SIGNING_KEY for the issuer anchor).",
    `Set ${GOVERNANCE_OPERATOR_PG_URL_ENV} to abraxas_governance_operator credentials for the sovereign database.`,
    "Run probe: npx tsx scripts/operations/probe-local-issuer-authority-readiness.ts (expect exit 0 when continuity row matches digest).",
    `If probe reports authority_bootstrap_required: run bootstrap --dry-run, then --apply only with ${GATE_B_LOCAL_BOOTSTRAP_APPROVAL_ENV}=1 on an operator machine (not Vercel production).`,
    "Share independent_verifier_pin JSON with Ansem (public anchor bundle only).",
  ];

  let refusal: string | null = null;
  if (input.apply) {
    if (misuse) refusal = misuse;
    else if (!approval) refusal = "gate_b_local_bootstrap_not_approved";
    else if (!governanceUrl) refusal = "governance_operator_database_unavailable";
  }

  const dryRunAllowed = OK;
  return {
    mode: input.apply ? "apply" : "dry_run",
    allowed: input.apply ? refusal === null : dryRunAllowed,
    refusal_reason: refusal,
    misuse_reason: misuse,
    steps,
    env_var_names: envNames,
    public_fingerprints: {
      receipt_signing_key: publicReceiptJwkFingerprint(
        signing.publicKeyJwk as { kty: "OKP"; crv: "Ed25519"; x: string },
      ),
      issuer_anchor: publicEd25519JwkFingerprint(anchor.publicKeyJwk),
      status_signer: publicEd25519JwkFingerprint(status.publicKeyJwk),
      governance: publicEd25519JwkFingerprint(governance.publicKeyJwk),
    },
    registry_json_preview_key_id: signing.signingKeyId,
    independent_verifier_pin: verifierPin,
    output_dir: input.outputDir ?? null,
  };
}

export function buildGateBLocalEnvMergePs1(input: {
  keysDir: string;
  anchorKeyId: string;
  statusSignerKeyId: string;
}): string {
  const keysDir = input.keysDir.replace(/'/g, "''");
  return [
    "# Gate B local issuer authority — appends issuer anchor + status signer to .env.local",
    "# Run from abraxas-app repo root. Does not print private keys to the console.",
    "# ABRAXAS_RECEIPT_VERIFICATION_REGISTRY is optional when ABRAXAS_SIGNING_KEY,",
    "# ABRAXAS_SIGNING_KEY_ID, and ABRAXAS_PUBLIC_KEY are already configured.",
    "param(",
    "  [string]$EnvLocalPath = (Join-Path (Get-Location) '.env.local')",
    `  [string]$KeysDir = '${keysDir}'`,
    ")",
    "$ErrorActionPreference = 'Stop'",
    "function Read-JwkOneLine([string]$Name) {",
    "  $raw = Get-Content -Raw -Path (Join-Path $KeysDir $Name)",
    "  return ($raw | ConvertFrom-Json | ConvertTo-Json -Compress -Depth 10)",
    "}",
    "$block = @(",
    "  ''",
    "  '# --- Gate B local issuer authority (generated) ---'",
    `  'ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID=${input.anchorKeyId}'`,
    "  \"ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PUBLIC_JWK=$(Read-JwkOneLine 'anchor.public.jwk')\"",
    "  \"ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK=$(Read-JwkOneLine 'anchor.private.jwk')\"",
    `  'ABRAXAS_STATUS_SIGNER_KEY_ID=${input.statusSignerKeyId}'`,
    "  \"ABRAXAS_STATUS_SIGNER_PUBLIC_JWK=$(Read-JwkOneLine 'status-signer.public.jwk')\"",
    "  \"ABRAXAS_STATUS_SIGNER_PRIVATE_JWK=$(Read-JwkOneLine 'status-signer.private.jwk')\"",
    ") -join \"`n\"",
    "Add-Content -Path $EnvLocalPath -Value $block",
    "Write-Host \"Appended Gate B issuer authority env vars to $EnvLocalPath\"",
    "",
  ].join("\n");
}

export function writeGateBLocalIssuerKeysOnly(input: {
  env: Record<string, string | undefined>;
  outputDir: string;
}):
  | {
      ok: typeof OK;
      wrote_files: string[];
      public_fingerprints: Record<string, string | null>;
      independent_verifier_pin: ReturnType<typeof buildTrustAnchorBundleV1>;
      registry_env_optional_note: string;
    }
  | { ok: false; reason: string } {
  const misuse = gateBLocalBootstrapMisuseReason(input.env);
  if (misuse) return { ok: false, reason: misuse };

  const anchor = resolveOrGenerateKey(
    "gate-b-local-anchor",
    input.env,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PUBLIC_JWK,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID,
    DEFAULT_LOCAL_ANCHOR_KEY_ID,
  );
  const status = resolveOrGenerateKey(
    "gate-b-local-status",
    input.env,
    input.env.ABRAXAS_STATUS_SIGNER_PRIVATE_JWK,
    input.env.ABRAXAS_STATUS_SIGNER_PUBLIC_JWK,
    input.env.ABRAXAS_STATUS_SIGNER_KEY_ID,
    DEFAULT_LOCAL_STATUS_SIGNER_KEY_ID,
  );
  const runtimeEnvironment = resolveReceiptKeyRuntimeEnvironment(input.env);
  const pin = buildTrustAnchorBundleV1({
    anchorKeyId: anchor.signingKeyId,
    anchorPublicJwk: anchor.publicKeyJwk,
    environment: runtimeEnvironment,
    minimumRegistryVersionHint: INITIAL_ISSUER_REGISTRY_VERSION,
  });

  mkdirSync(input.outputDir, { recursive: OK });
  const wrote: string[] = [];
  const writeJwk = (name: string, jwk: JsonWebKey) => {
    const path = join(input.outputDir, name);
    writeFileSync(path, `${JSON.stringify(jwk, null, 2)}\n`, { mode: 0o600 });
    wrote.push(path);
  };
  writeJwk("anchor.private.jwk", anchor.privateKeyJwk);
  writeJwk("anchor.public.jwk", publicJwkFromPrivate(anchor.privateKeyJwk));
  writeJwk("status-signer.private.jwk", status.privateKeyJwk);
  writeJwk("status-signer.public.jwk", publicJwkFromPrivate(status.privateKeyJwk));
  const pinPath = join(input.outputDir, "independent-verifier-pin.json");
  writeFileSync(pinPath, `${JSON.stringify(pin, null, 2)}\n`);
  wrote.push(pinPath);
  const mergePath = join(input.outputDir, "gate-b-local-env.merge.ps1");
  writeFileSync(
    mergePath,
    buildGateBLocalEnvMergePs1({
      keysDir: input.outputDir,
      anchorKeyId: DEFAULT_LOCAL_ANCHOR_KEY_ID,
      statusSignerKeyId: DEFAULT_LOCAL_STATUS_SIGNER_KEY_ID,
    }),
    { mode: 0o600 },
  );
  wrote.push(mergePath);

  return {
    ok: OK,
    wrote_files: wrote,
    public_fingerprints: {
      issuer_anchor: publicEd25519JwkFingerprint(anchor.publicKeyJwk),
      status_signer: publicEd25519JwkFingerprint(status.publicKeyJwk),
    },
    independent_verifier_pin: pin,
    registry_env_optional_note:
      "ABRAXAS_RECEIPT_VERIFICATION_REGISTRY is optional when ABRAXAS_SIGNING_KEY, ABRAXAS_SIGNING_KEY_ID, and ABRAXAS_PUBLIC_KEY are set; probe may still exit 2 until merge script is applied and governance/continuity are satisfied.",
  };
}

export async function applyGateBLocalIssuerBootstrap(input: {
  env: Record<string, string | undefined>;
  outputDir: string;
}): Promise<
  | {
      ok: typeof OK;
      registry_version: number;
      authority_state_digest: string;
      independent_verifier_pin: ReturnType<typeof buildTrustAnchorBundleV1>;
      wrote_files: string[];
    }
  | { ok: false; reason: string }
> {
  const applyRequested = OK;
  const plan = planGateBLocalIssuerBootstrap({
    env: input.env,
    outputDir: input.outputDir,
    apply: applyRequested,
  });
  if (!plan.allowed || plan.refusal_reason) {
    return { ok: false, reason: plan.refusal_reason ?? "gate_b_local_bootstrap_refused" };
  }

  const signing = loadReceiptSigningKeyFromEnv(input.env) ?? generateTestSigningKeyPair("gate-b-local-receipt");
  const runtimeEnvironment = resolveReceiptKeyRuntimeEnvironment(input.env);
  const anchor = resolveOrGenerateKey(
    "gate-b-local-anchor",
    input.env,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PUBLIC_JWK,
    input.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID,
    DEFAULT_LOCAL_ANCHOR_KEY_ID,
  );
  const status = resolveOrGenerateKey(
    "gate-b-local-status",
    input.env,
    input.env.ABRAXAS_STATUS_SIGNER_PRIVATE_JWK,
    input.env.ABRAXAS_STATUS_SIGNER_PUBLIC_JWK,
    input.env.ABRAXAS_STATUS_SIGNER_KEY_ID,
    DEFAULT_LOCAL_STATUS_SIGNER_KEY_ID,
  );
  const governance = resolveOrGenerateKey(
    "gate-b-local-governance",
    input.env,
    input.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_PRIVATE_JWK,
    input.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_PUBLIC_JWK,
    input.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_KEY_ID,
    "gate-b-local-governance",
  );

  mkdirSync(input.outputDir, { recursive: OK });
  const wrote: string[] = [];
  const writeKey = (name: string, jwk: JsonWebKey) => {
    const path = join(input.outputDir, name);
    writeFileSync(path, `${JSON.stringify(jwk, null, 2)}\n`, { mode: 0o600 });
    wrote.push(path);
  };
  writeKey("anchor.private.jwk", anchor.privateKeyJwk);
  writeKey("status-signer.private.jwk", status.privateKeyJwk);
  writeKey("governance.private.jwk", governance.privateKeyJwk);
  const pinPath = join(input.outputDir, "independent-verifier-pin.json");
  const pin = buildTrustAnchorBundleV1({
    anchorKeyId: anchor.signingKeyId,
    anchorPublicJwk: anchor.publicKeyJwk,
    environment: runtimeEnvironment,
    minimumRegistryVersionHint: INITIAL_ISSUER_REGISTRY_VERSION,
  });
  writeFileSync(pinPath, `${JSON.stringify(pin, null, 2)}\n`);
  wrote.push(pinPath);

  const ceremonyEnv: Record<string, string | undefined> = {
    ...input.env,
    ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID: anchor.signingKeyId,
    ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PUBLIC_JWK: JSON.stringify(anchor.publicKeyJwk),
    ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK: JSON.stringify(anchor.privateKeyJwk),
    ABRAXAS_STATUS_SIGNER_KEY_ID: status.signingKeyId,
    ABRAXAS_STATUS_SIGNER_PUBLIC_JWK: JSON.stringify(status.publicKeyJwk),
    ABRAXAS_STATUS_SIGNER_PRIVATE_JWK: JSON.stringify(status.privateKeyJwk),
    [RECEIPT_VERIFICATION_REGISTRY_ENV]: buildReceiptVerificationRegistryJson(signing, runtimeEnvironment),
  };

  const described = describeConfiguredIssuerAuthority({
    env: ceremonyEnv,
    anchorKeyId: anchor.signingKeyId,
  });
  if (!described.ok) return { ok: false, reason: described.reason };

  const existing = await resolveIssuerAuthorityRegistryContinuity({
    env: ceremonyEnv,
    anchorKeyId: anchor.signingKeyId,
  });
  if (existing.ok) {
    return {
      ok: OK,
      registry_version: existing.registryVersion,
      authority_state_digest: existing.authorityStateDigest,
      independent_verifier_pin: pin,
      wrote_files: wrote,
    };
  }
  if (existing.reason !== "authority_bootstrap_required") {
    return { ok: false, reason: existing.reason };
  }

  const installed = await installDisposableGovernanceTrustPin({
    env: ceremonyEnv,
    environment: described.environment,
    governance,
    anchorKeyId: anchor.signingKeyId,
    anchorPublicJwk: anchor.publicKeyJwk,
    authorityKeys: [{ key_id: signing.signingKeyId, public_jwk: signing.publicKeyJwk }],
    statusSigners: [{ key_id: status.signingKeyId, public_jwk: status.publicKeyJwk }],
    changeTicket: "gate-b-local-disposable-governance",
  });
  if (!installed.ok) return { ok: false, reason: installed.reason };

  const authorityState = loadIssuerAuthorityState(ceremonyEnv);
  if (!authorityState.ok) return { ok: false, reason: authorityState.reason };

  const authorization = {
    document: "abraxas_issuer_authority_change/1.0.0" as const,
    environment: described.environment,
    change: "bootstrap" as const,
    registry_version: INITIAL_ISSUER_REGISTRY_VERSION,
    supersedes_registry_version: null,
    authority_state_digest: described.authorityStateDigest,
    anchor_key_id: anchor.signingKeyId,
    anchor_fingerprint: publicEd25519JwkFingerprint(anchor.publicKeyJwk) ?? "",
  };
  const governanceApproval = {
    document: "abraxas_authority_governance_approval/1.0.0" as const,
    schema_version: "1.0.0" as const,
    environment: authorization.environment,
    action: classifyGovernanceAction({
      change: authorization.change,
      statuses: [...authorityState.keys, ...authorityState.statusSigners].map((key) => key.status),
    }),
    registry_version: authorization.registry_version,
    supersedes_registry_version: authorization.supersedes_registry_version,
    authority_state_digest: authorization.authority_state_digest,
    governance_key_id: governance.signingKeyId,
  };
  const bootstrapped = await applyIssuerAuthorityChangeAuthorization({
    env: ceremonyEnv,
    authorization,
    signatureBase64Url: signIssuerAuthorityChangeAuthorization({
      authorization,
      anchorPrivateJwk: anchor.privateKeyJwk,
    }),
    governanceApproval,
    governanceSignatureBase64Url: signAuthorityGovernanceApproval({
      approval: governanceApproval,
      governancePrivateJwk: governance.privateKeyJwk,
    }),
  });
  if (!bootstrapped.ok) return { ok: false, reason: bootstrapped.reason };

  return {
    ok: OK,
    registry_version: bootstrapped.registryVersion,
    authority_state_digest: bootstrapped.authorityStateDigest,
    independent_verifier_pin: pin,
    wrote_files: wrote,
  };
}