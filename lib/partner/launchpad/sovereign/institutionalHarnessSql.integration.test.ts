import { readFileSync } from "node:fs";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { VERIFICATION_REQUEST_UPSERT_SQL } from "./verificationExecution";

const enabled = process.env.ABRAXAS_LAUNCHPAD_SQL_FIXTURE === "1";

describe.runIf(enabled)("Launchpad migration 159 slice on disposable PostgreSQL", () => {
  it("preserves scope, upsert, lifecycle linkage and client denial on repeat apply", async () => {
    // Known disposable GitHub Actions service only. No runtime connection strings are used.
    const client = new pg.Client({ host: "127.0.0.1", port: 5432, database: "postgres", user: "postgres", password: "postgres" });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query(`
        CREATE ROLE anon;
        CREATE ROLE authenticated;
        CREATE ROLE harness_fixture_writer BYPASSRLS;
        CREATE TABLE public.partners (partner_id text PRIMARY KEY);
        CREATE TABLE public.partner_launchpad_applications (id uuid PRIMARY KEY);
        INSERT INTO public.partners VALUES ('fixture'), ('other-tenant');
        INSERT INTO public.partner_launchpad_applications VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
      `);
      const supplement = readFileSync("scripts/operations/migration-159-launchpad-harness-persistence-supplement.sql", "utf8")
        .replace(/^begin;\r?$/mi, "").replace(/^commit;\r?$/mi, "");
      await client.query(supplement);
      await client.query(supplement);
      const privileges = await client.query<{ denied: boolean }>(`
        SELECT bool_and(c.relrowsecurity
          AND NOT has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
          AND NOT has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE')) AS denied
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname IN
          ('partner_launchpad_verification_requests','partner_launchpad_harness_receipts','partner_launchpad_usage_events')
        HAVING count(*) = 3
      `);
      expect(privileges.rows).toEqual([{ denied: true }]);

      const app = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      await client.query(`
        GRANT SELECT (id, idempotency_key, status, scenario_id, application_id, partner_id, policy_id, policy_version),
          INSERT (application_id, partner_id, policy_id, policy_version, scenario_id, idempotency_key, status),
          UPDATE (status)
        ON public.partner_launchpad_verification_requests TO harness_fixture_writer;
        SET LOCAL ROLE harness_fixture_writer;
      `);
      const params = [app, "fixture", "policy", 1, "approved", "fixture-once"];
      const [first] = (await client.query(VERIFICATION_REQUEST_UPSERT_SQL, params)).rows;
      const [retry] = (await client.query(VERIFICATION_REQUEST_UPSERT_SQL, params)).rows;
      expect(first).toEqual(retry);
      expect((await client.query(VERIFICATION_REQUEST_UPSERT_SQL,
        ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "other-tenant", ...params.slice(2)]
      )).rowCount).toBe(0);
      expect((await client.query(VERIFICATION_REQUEST_UPSERT_SQL,
        [app, "fixture", "other-policy", 1, "approved", "fixture-once"]
      )).rowCount).toBe(0);
      await client.query("RESET ROLE");
      const receipt = `INSERT INTO public.partner_launchpad_harness_receipts
        (verification_request_id, receipt_id, application_id, partner_id, policy_id, policy_version,
         public_payload, signature, expires_at)
        VALUES ($1::uuid, 'receipt-fixture', $2::uuid, 'fixture', 'policy', 1, '{}', 'fixture-only', now())
        ON CONFLICT (receipt_id) DO NOTHING`;
      expect((await client.query(receipt, [first.id, app])).rowCount).toBe(1);
      expect((await client.query(receipt, [first.id, app])).rowCount).toBe(0);
      await client.query(`INSERT INTO public.partner_launchpad_usage_events
        (application_id, partner_id, event_kind) VALUES ($1::uuid, 'fixture', 'verification_harness')`, [app]);
      const read = `SELECT r.receipt_id, v.status
        FROM public.partner_launchpad_harness_receipts r
        JOIN public.partner_launchpad_verification_requests v ON v.id = r.verification_request_id
        WHERE r.application_id = $1::uuid AND r.partner_id = $2`;
      expect((await client.query(read, [app, "fixture"])).rows).toEqual([
        { receipt_id: "receipt-fixture", status: "completed" },
      ]);
      expect((await client.query(read, [app, "other-tenant"])).rows).toEqual([]);
      for (const role of ["anon", "authenticated"]) {
        await client.query("SAVEPOINT client_access");
        await client.query(role === "anon" ? "SET LOCAL ROLE anon" : "SET LOCAL ROLE authenticated");
        await expect(client.query(read, [app, "fixture"])).rejects.toMatchObject({ code: "42501" });
        await client.query("ROLLBACK TO SAVEPOINT client_access");
      }
    } finally {
      await client.query("ROLLBACK");
      await client.end();
    }
  });
});
