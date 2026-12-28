import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { expect, it } from "vitest";
import { inspectWriter } from "./sovereign-authority-writer-preflight";

const fixtureUrl = process.env.MAIN_PREFLIGHT_TEST_PG_URL;
const test = fixtureUrl ? it : it.skip;

test("reads an authorized disposable binding and rejects stale, suspended or mismatched authority without writes", async () => {
  const url = new URL(fixtureUrl!);
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/main_preflight_fixture") {
    throw new Error("Use a dedicated loopback main_preflight_fixture database");
  }
  const admin = new Pool({ connectionString: url.href });
  url.username = "operator_fixture_writer";
  url.password = "disposable_writer_only";
  const writer = new Pool({ connectionString: url.href });
  const input = {
    database: "main_preflight_fixture", role: "operator_fixture_writer",
    applicationId: "a0000000-0000-4000-a000-000000000001", partnerId: "fixture-partner",
  };
  const source = {
    id: input.applicationId, partner_id: input.partnerId, policy_id: "pinned",
    policy_version: 2, environment: "sandbox", status: "active", updated_at: "2026-01-01T00:00:00Z",
  };
  try {
    await admin.query(`
      create role operator_fixture_writer login password 'disposable_writer_only' bypassrls;
      create role anon; create role authenticated; create role service_role;
      create table public.partners (partner_id text primary key);
      create table public.partner_launchpad_applications (
        id uuid primary key, partner_id text, policy_id text, policy_version integer,
        environment text, status text, authority_source_revision timestamptz
      );
      create table public.decision_receipts (id text primary key);
      create table public.partner_launchpad_signed_receipts (receipt_id text references public.decision_receipts(id));
      grant select on public.partners, public.partner_launchpad_applications to operator_fixture_writer;
    `);
    await admin.query("insert into public.partners values ($1)", [input.partnerId]);
    await admin.query("insert into public.partner_launchpad_applications values ($1,$2,$3,$4,$5,$6,$7)",
      [source.id, source.partner_id, source.policy_id, source.policy_version, source.environment, source.status, source.updated_at]);
    const run = (overrides: Partial<typeof source> = {}) => inspectWriter(writer, input, async () => ({ ...source, ...overrides }));
    expect((await run()).result).toBe("migration_159_relations_absent");
    for (const name of ["migration-159-launchpad-harness-persistence-supplement.sql", "launchpad-harness-authority-lock.sql"]) {
      await admin.query(readFileSync(new URL(name, import.meta.url), "utf8"));
    }
    await admin.query(`
      grant select, insert, update on public.partner_launchpad_verification_requests to operator_fixture_writer;
      grant select, insert on public.partner_launchpad_harness_receipts to operator_fixture_writer;
      grant insert on public.partner_launchpad_usage_events to operator_fixture_writer;
      grant execute on function public.abraxas_lock_launchpad_harness_authority(uuid,text,text,integer,timestamptz)
        to operator_fixture_writer;
    `);
    expect((await run()).result).toBe("ready");
    expect((await run({ partner_id: "other-tenant" })).result).toBe("institutional_authority_mismatch");
    expect((await run({ updated_at: "2026-02-01T00:00:00Z" })).result).toBe("institutional_authority_stale");
    expect((await run({ status: "suspended" })).result).toBe("application_inactive");
    expect((await inspectWriter(writer, { ...input, role: "wrong-role" }, async () => source)).result)
      .toBe("unexpected_database_or_role");
    const counts = await admin.query(`select
      (select count(*)::int from public.partner_launchpad_verification_requests) as requests,
      (select count(*)::int from public.partner_launchpad_harness_receipts) as receipts,
      (select count(*)::int from public.partner_launchpad_usage_events) as usage`);
    expect(counts.rows[0]).toEqual({ requests: 0, receipts: 0, usage: 0 });
  } finally {
    await Promise.all([writer.end(), admin.end()]);
  }
}, 20_000);
