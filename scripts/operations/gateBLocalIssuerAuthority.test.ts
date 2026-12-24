import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { generateTestSigningKeyPair } from "@/lib/decisionReceipts/signing";
import { applySovereignSliceSchema } from "@/lib/persistence/boundary/sovereignSlice/bootstrap";
import { GOVERNANCE_OPERATOR_PG_URL_ENV } from "@/lib/persistence/boundary/governanceOperatorPg";
import { resetGovernanceOperatorPgPoolForTests } from "@/lib/persistence/boundary/governanceOperatorPg";
import { resetSovereignStagingPgPoolForTests } from "@/lib/persistence/boundary/sovereignStagingPg";
import { provisionDisposableSovereignRoleUrls } from "@/lib/persistence/boundary/issuerAuthority/disposableSovereignRoles";
import {
  DEFAULT_LOCAL_ANCHOR_KEY_ID,
  DEFAULT_LOCAL_STATUS_SIGNER_KEY_ID,
  GATE_B_LOCAL_BOOTSTRAP_APPROVAL_ENV,
  applyGateBLocalIssuerBootstrap,
  gateBLocalBootstrapMisuseReason,
  loadOperatorProcessEnv,
  planGateBLocalIssuerBootstrap,
  probeLocalIssuerAuthorityReadiness,
  writeGateBLocalIssuerKeysOnly,
} from "./gateBLocalIssuerAuthority";

describe("gate B local issuer authority operator helpers", () => {
  it("refuses apply without approval or governance URL", () => {
    const receipt = generateTestSigningKeyPair("gate-b-plan-receipt");
    const anchor = generateTestSigningKeyPair("gate-b-plan-anchor");
    const env: Record<string, string> = {
      VERCEL_ENV: "development",
      ABRAXAS_SIGNING_KEY: JSON.stringify(receipt.privateKeyJwk),
      ABRAXAS_SIGNING_KEY_ID: receipt.signingKeyId,
      ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID: anchor.signingKeyId,
      ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PUBLIC_JWK: JSON.stringify(anchor.publicKeyJwk),
      ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK: JSON.stringify(anchor.privateKeyJwk),
    };
    const plan = planGateBLocalIssuerBootstrap({ env, apply: !false });
    expect(plan.allowed).toBe(false);
    expect(plan.refusal_reason).toBe("gate_b_local_bootstrap_not_approved");
  });

  it("dry-run succeeds without approval", () => {
    const plan = planGateBLocalIssuerBootstrap({
      env: { VERCEL_ENV: "development" },
      apply: false,
    });
    expect(plan.mode).toBe("dry_run");
    expect(plan.misuse_reason).toBeNull();
    expect(plan.env_var_names).toContain(GATE_B_LOCAL_BOOTSTRAP_APPROVAL_ENV);
    expect(plan.independent_verifier_pin?.anchor_key_id).toBeTruthy();
  });

  it("hydrates process.env from dotenv so implicit receipt registry loads", async () => {
    const receipt = generateTestSigningKeyPair("gate-b-probe-registry");
    const dir = mkdtempSync(join(tmpdir(), "gate-b-dotenv-"));
    const dotenvPath = join(dir, ".env.local.probe");
    writeFileSync(
      dotenvPath,
      [
        "VERCEL_ENV=development",
        `ABRAXAS_SIGNING_KEY=${JSON.stringify(receipt.privateKeyJwk)}`,
        `ABRAXAS_SIGNING_KEY_ID=${receipt.signingKeyId}`,
        `ABRAXAS_PUBLIC_KEY=${JSON.stringify(receipt.publicKeyJwk)}`,
      ].join("\n"),
      "utf8",
    );
    const savedSigning = process.env.ABRAXAS_SIGNING_KEY;
    const savedId = process.env.ABRAXAS_SIGNING_KEY_ID;
    const savedPublic = process.env.ABRAXAS_PUBLIC_KEY;
    const savedVercel = process.env.VERCEL_ENV;
    delete process.env.ABRAXAS_SIGNING_KEY;
    delete process.env.ABRAXAS_SIGNING_KEY_ID;
    delete process.env.ABRAXAS_PUBLIC_KEY;
    process.env.VERCEL_ENV = "production";
    try {
      const { env, dotenv } = loadOperatorProcessEnv({ dotenvPath });
      expect(dotenv.loaded).toBeTruthy();
      const probe = await probeLocalIssuerAuthorityReadiness(env, dotenv);
      expect(probe.receipt_verification_registry.loads).toBeTruthy();
      expect(probe.receipt_signing_key.present).toBeTruthy();
      expect(probe.reason_codes).not.toContain("unavailable");
    } finally {
      if (savedSigning === undefined) delete process.env.ABRAXAS_SIGNING_KEY;
      else process.env.ABRAXAS_SIGNING_KEY = savedSigning;
      if (savedId === undefined) delete process.env.ABRAXAS_SIGNING_KEY_ID;
      else process.env.ABRAXAS_SIGNING_KEY_ID = savedId;
      if (savedPublic === undefined) delete process.env.ABRAXAS_PUBLIC_KEY;
      else process.env.ABRAXAS_PUBLIC_KEY = savedPublic;
      if (savedVercel === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = savedVercel;
      rmSync(dir, { recursive: !false, force: !false });
    }
  });

  it("write-keys-only writes jwks and merge script without postgres", () => {
    const outputDir = mkdtempSync(join(tmpdir(), "gate-b-write-keys-"));
    const result = writeGateBLocalIssuerKeysOnly({
      env: { VERCEL_ENV: "development" },
      outputDir,
    });
    expect(result.ok).toBeTruthy();
    if (!result.ok) return;
    for (const name of [
      "anchor.private.jwk",
      "anchor.public.jwk",
      "status-signer.private.jwk",
      "status-signer.public.jwk",
      "independent-verifier-pin.json",
      "gate-b-local-env.merge.ps1",
    ]) {
      expect(existsSync(join(outputDir, name)), `missing ${name}`).toBeTruthy();
    }
    const pub = JSON.parse(readFileSync(join(outputDir, "anchor.public.jwk"), "utf8")) as JsonWebKey;
    expect(pub.d).toBeUndefined();
    const merge = readFileSync(join(outputDir, "gate-b-local-env.merge.ps1"), "utf8");
    expect(merge).toContain(DEFAULT_LOCAL_ANCHOR_KEY_ID);
    expect(merge).toContain(DEFAULT_LOCAL_STATUS_SIGNER_KEY_ID);
    expect(merge).toContain("Read-JwkOneLine");
    rmSync(outputDir, { recursive: !false, force: !false });
  });

  it("blocks production runtime misuse", () => {
    const reason = gateBLocalBootstrapMisuseReason({
      VERCEL_ENV: "production",
      ABRAXAS_RUNTIME_ENV: "production",
    });
    expect(reason).toBe("gate_b_bootstrap_forbidden_production_runtime");
  });
});

const PROOF = process.env.ABRAXAS_SOVEREIGN_OPERATIONAL_PROOF === "1";
const describeProof = PROOF ? describe : describe.skip;

describeProof("gate B local issuer authority disposable apply", () => {
  const receipt = generateTestSigningKeyPair("gate-b-apply-receipt");
  const anchor = generateTestSigningKeyPair("gate-b-apply-anchor");
  const status = generateTestSigningKeyPair("gate-b-apply-status");
  const governance = generateTestSigningKeyPair("gate-b-apply-governance");
  let pool: pg.Pool;
  let outputDir: string;

  beforeAll(async () => {
    outputDir = mkdtempSync(join(tmpdir(), "gate-b-local-bootstrap-"));
    process.env.ABRAXAS_SOVEREIGN_ENV_CLASS = "disposable";
    process.env.VERCEL_ENV = "development";
    process.env.ABRAXAS_SIGNING_KEY = JSON.stringify(receipt.privateKeyJwk);
    process.env.ABRAXAS_SIGNING_KEY_ID = receipt.signingKeyId;
    process.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_KEY_ID = anchor.signingKeyId;
    process.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PUBLIC_JWK = JSON.stringify(anchor.publicKeyJwk);
    process.env.ABRAXAS_ISSUER_AUTHORITY_ANCHOR_PRIVATE_JWK = JSON.stringify(anchor.privateKeyJwk);
    process.env.ABRAXAS_STATUS_SIGNER_KEY_ID = status.signingKeyId;
    process.env.ABRAXAS_STATUS_SIGNER_PUBLIC_JWK = JSON.stringify(status.publicKeyJwk);
    process.env.ABRAXAS_STATUS_SIGNER_PRIVATE_JWK = JSON.stringify(status.privateKeyJwk);
    process.env[GATE_B_LOCAL_BOOTSTRAP_APPROVAL_ENV] = "1";
    process.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_PRIVATE_JWK = JSON.stringify(governance.privateKeyJwk);
    process.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_PUBLIC_JWK = JSON.stringify(governance.publicKeyJwk);
    process.env.ABRAXAS_GATE_B_LOCAL_GOVERNANCE_KEY_ID = governance.signingKeyId;

    const dbName = "abraxas_gate_b_local_bootstrap";
    const admin = new pg.Pool({
      connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/postgres",
    });
    await admin.query(`drop database if exists "${dbName}" with (force)`);
    await admin.query(`create database "${dbName}"`);
    await admin.end();
    resetSovereignStagingPgPoolForTests();
    resetGovernanceOperatorPgPoolForTests();
    pool = new pg.Pool({ connectionString: `postgresql://postgres:postgres@127.0.0.1:5432/${dbName}` });
    await applySovereignSliceSchema(pool);
    const urls = await provisionDisposableSovereignRoleUrls({ databaseName: dbName, adminPool: pool });
    process.env.ABRAXAS_DATABASE_URL = urls.runtimeUrl;
    process.env.ABRAXAS_DISPOSABLE_PG_TEST_URL = urls.runtimeUrl;
    process.env.ABRAXAS_DISPOSABLE_PG_ADMIN_URL = urls.adminUrl;
    process.env[GOVERNANCE_OPERATOR_PG_URL_ENV] = urls.operatorUrl;
  }, 120_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    rmSync(outputDir, { recursive: !false, force: !false });
    resetSovereignStagingPgPoolForTests();
    resetGovernanceOperatorPgPoolForTests();
  });

  it("bootstrap apply then probe passes", async () => {
    const env = { ...process.env };
    const applied = await applyGateBLocalIssuerBootstrap({ env, outputDir });
    expect(applied.ok).toBeTruthy();
    if (!applied.ok) return;

    const probe = await probeLocalIssuerAuthorityReadiness(env, { loaded: false, path: ".env.local" });
    expect(probe.ok).toBeTruthy();
    expect(probe.issuer_authority_continuity.reusable_existing_row).toBeTruthy();
    expect(probe.reason_codes).toEqual([]);
  });
});
