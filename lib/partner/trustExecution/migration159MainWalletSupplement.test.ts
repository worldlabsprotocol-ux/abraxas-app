// FILE: lib/partner/trustExecution/migration159MainWalletSupplement.test.ts

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SUPPLEMENT = join(
  process.cwd(),
  "scripts/operations/migration-159-wallet-execution-supplement-main.sql",
);
const MIGRATION_159 = join(process.cwd(), "supabase/migrations/159_trust_execution_transactional_state.sql");

describe("migration 159 MAIN wallet supplement (Gate A)", () => {
  const body = readFileSync(SUPPLEMENT, "utf8");
  const migration159 = readFileSync(MIGRATION_159, "utf8");

  it("includes only wallet execution objects, not launchpad harness DDL", () => {
    expect(body).toContain("wallet_scoped_trust_challenges");
    expect(body).toContain("partner_launchpad_signed_receipts");
    expect(body).not.toMatch(/create table if not exists public\.partner_launchpad_harness_receipts/);
    expect(body).not.toMatch(/create table if not exists public\.partner_launchpad_verification_requests/);
    expect(body).not.toMatch(/\bdrop table\b/i);
  });

  it("uses Supabase-safe pgcrypto search_path for atomic consume", () => {
    expect(body).toMatch(/set search_path = pg_catalog, public, extensions/);
    expect(body).toMatch(/encode\(digest\(p_challenge_id, 'sha256'\), 'hex'\)/);
    expect(body).not.toContain("pg_catalog.digest");
  });

  it("matches migration 159 wallet challenge and outcome column contracts", () => {
    for (const fragment of [
      "constraint wallet_scoped_trust_challenges_nonce_uq unique (nonce)",
      "decision_result   text not null check (decision_result in ('approved', 'denied', 'indeterminate'))",
      "receipt_id text primary key references public.decision_receipts(id)",
    ]) {
      expect(body).toContain(fragment);
      expect(migration159).toContain(fragment);
    }
  });

  it("documents replay rejection smoke fixture", () => {
    const smoke = readFileSync(
      join(process.cwd(), "scripts/operations/fixtures/gate-a-atomic-consume-replay-smoke.sql"),
      "utf8",
    );
    expect(smoke).toContain("abraxas_consume_wallet_scoped_trust_challenge_atomic");
    expect(smoke).toContain("replay_consume_result");
  });
});