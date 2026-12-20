// FILE: lib/partner/trustExecution/migration159SchemaContract.test.ts

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION_159 = "159_trust_execution_transactional_state.sql";

describe("migration 159 schema contract", () => {
  it("does not duplicate wallet trust objects in earlier supabase migrations", () => {
    const dir = join(process.cwd(), "supabase/migrations");
    const prior = readdirSync(dir).filter((name) => name.endsWith(".sql") && name < MIGRATION_159);
    const bodies = prior.map((name) => readFileSync(join(dir, name), "utf8")).join("\n");
    expect(bodies).not.toMatch(/create table if not exists public\.wallet_scoped_trust_challenges/);
    expect(bodies).not.toMatch(/create table if not exists public\.wallet_scoped_trust_execution_outcomes/);
    expect(bodies).not.toMatch(/abraxas_consume_wallet_scoped_trust_challenge_atomic/);
    expect(bodies).not.toMatch(/create table if not exists public\.partner_launchpad_harness_receipts/);
  });

  it("keeps trust execution receipt links separate from harness denormalized receipts", () => {
    const body = readFileSync(join(process.cwd(), "supabase/migrations", MIGRATION_159), "utf8");
    expect(body).toContain("references public.decision_receipts(id)");
    expect(body).toContain("partner_launchpad_harness_receipts");
    expect(body).toContain("public_payload jsonb not null");
    const signedBlock = body.split("create table if not exists public.partner_launchpad_signed_receipts")[1]
      ?.split("create table if not exists public.partner_launchpad_harness_receipts")[0];
    expect(signedBlock).toBeDefined();
    expect(signedBlock).toContain("references public.decision_receipts(id)");
    expect(signedBlock).not.toContain("public_payload");
  });

  it("uses idempotent create and replace only for the consume RPC", () => {
    const body = readFileSync(join(process.cwd(), "supabase/migrations", MIGRATION_159), "utf8");
    expect(body).not.toMatch(/\bdrop table\b/i);
    expect(body).not.toMatch(/\balter table\b[^;]*\bdrop\b/i);
    expect(body).toContain("create or replace function public.abraxas_consume_wallet_scoped_trust_challenge_atomic");
  });
});