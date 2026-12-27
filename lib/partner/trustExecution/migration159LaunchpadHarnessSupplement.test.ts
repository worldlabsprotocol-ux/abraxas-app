// FILE: lib/partner/trustExecution/migration159LaunchpadHarnessSupplement.test.ts
// Contract check for the operator-approved Launchpad harness supplement.
// This test does not apply SQL and does not touch Production.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SUPPLEMENT = join(
  process.cwd(),
  "scripts/operations/migration-159-launchpad-harness-persistence-supplement.sql",
);
const MIGRATION_159 = join(process.cwd(), "supabase/migrations/159_trust_execution_transactional_state.sql");
const VERIFY = join(
  process.cwd(),
  "scripts/operations/verify-migration-159-launchpad-harness-persistence.sql",
);

describe("migration 159 Launchpad harness persistence supplement", () => {
  const body = readFileSync(SUPPLEMENT, "utf8");
  const migration159 = readFileSync(MIGRATION_159, "utf8");

  it("creates the three missing Launchpad tables in dependency order", () => {
    expect(body).toContain("create table if not exists public.partner_launchpad_verification_requests");
    expect(body).toContain("create table if not exists public.partner_launchpad_harness_receipts");
    expect(body).toContain("create table if not exists public.partner_launchpad_usage_events");
    expect(body.indexOf("partner_launchpad_verification_requests"))
      .toBeLessThan(body.indexOf("partner_launchpad_harness_receipts"));
    expect(body.indexOf("partner_launchpad_harness_receipts"))
      .toBeLessThan(body.indexOf("partner_launchpad_usage_events"));
  });

  it("preserves harness → verification_requests FK and does not drop objects", () => {
    expect(body).toMatch(
      /verification_request_id uuid references public\.partner_launchpad_verification_requests\(id\) on delete set null/,
    );
    expect(body).not.toMatch(/\bdrop table\b/i);
    expect(body).not.toMatch(/create table if not exists public\.verification_requests\b/);
    expect(body).toMatch(/Do NOT substitute public\.verification_requests/);
  });

  it("matches migration 159 column contracts for the three Launchpad tables", () => {
    for (const fragment of [
      "idempotency_key text unique",
      "status text not null default 'completed' check (status in ('pending', 'completed', 'failed'))",
      "public_payload jsonb not null",
      "signature text not null",
      "event_kind text not null",
    ]) {
      expect(body).toContain(fragment);
      expect(migration159).toContain(fragment);
    }
  });

  it("enables RLS and revokes anon/authenticated while granting service_role when present", () => {
    expect(body).toContain("enable row level security");
    expect(body).toContain("revoke all on public.partner_launchpad_verification_requests from anon");
    expect(body).toContain("grant select, insert, update, delete on public.partner_launchpad_verification_requests to service_role");
  });

  it("ships a verify script for founder-authorized apply", () => {
    const verify = readFileSync(VERIFY, "utf8");
    expect(verify).toContain("partner_launchpad_verification_requests");
    expect(verify).toContain("partner_launchpad_harness_receipts");
    expect(verify).toContain("partner_launchpad_usage_events");
  });
});
