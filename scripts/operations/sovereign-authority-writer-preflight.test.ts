import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { inspectWriter } from "./sovereign-authority-writer-preflight";

const input = {
  database: "fixture", role: "writer", applicationId: "a0000000-0000-4000-a000-000000000001", partnerId: "fixture-partner",
};
const source = {
  id: input.applicationId, partner_id: input.partnerId, policy_id: "pinned",
  policy_version: 2, environment: "sandbox", status: "active", updated_at: "2026-01-01T00:00:00Z",
};

function fixture(options: { database?: string; rights?: boolean; rls?: boolean; hidden?: boolean;
  revision?: string; status?: string; missingSource?: boolean; absentHarness?: boolean;
  loginRole?: string; elevated?: boolean; wrongTenant?: boolean; wrongApplication?: boolean } = {}) {
  const load = vi.fn(async () => options.missingSource ? null : source);
  const release = vi.fn();
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("current_database()")) return { rows: [{
      database: options.database ?? input.database, current_role: input.role, login_role: options.loginRole ?? input.role,
      schema_usage: true, uuid_function: true, elevated_role: options.elevated ?? false,
    }] };
    if (sql.includes("with requirements")) return { rows: [
      { name: "partners", present: true, rights: options.rights ?? true, parent_key: true },
      { name: "partner_launchpad_applications", present: true, rights: true, parent_key: true, rls_applies: options.rls },
      { name: "partner_launchpad_signed_receipts", present: true, rights: true },
      ...["verification_requests", "harness_receipts", "usage_events"].map((name) => ({
        name: "partner_launchpad_" + name, present: !options.absentHarness, rights: true, rls_enabled: true,
      })),
    ] };
    if (sql.includes("parent_visible")) return { rows: options.hidden ? [] : [{
      ...source,
      id: options.wrongApplication ? "b0000000-0000-4000-a000-000000000001" : source.id,
      partner_id: options.wrongTenant ? "other-partner" : source.partner_id,
      updated_at: options.revision ?? source.updated_at, status: options.status ?? source.status, parent_visible: true,
    }] };
    if (sql.includes("to_regprocedure")) return { rows: [{ present: true, can_execute: true, protected: true }] };
    return { rows: [] };
  });
  const pool = { connect: async () => ({ query, release }) } as unknown as Pick<Pool, "connect">;
  return { run: () => inspectWriter(pool, input, load), query, release, load };
}

describe("institutional writer operator preflight", () => {
  it.each([
    ["ready", {}],
    ["unexpected_database_or_role", { database: "wrong-database" }],
    ["unexpected_database_or_role", { loginRole: "migration-admin" }],
    ["elevated_writer_role_denied", { elevated: true }],
    ["runtime_privileges_missing", { rights: false }],
    ["institutional_authority_missing", { missingSource: true }],
    ["institutional_authority_stale", { revision: "2025-01-01T00:00:00Z" }],
    ["institutional_authority_conflict", { wrongTenant: true }],
    ["institutional_authority_mismatch", { wrongApplication: true }],
    ["application_inactive", { status: "suspended" }],
    ["authority_or_parent_hidden_by_rls", { rls: true, hidden: true }],
    ["migration_159_relations_absent", { absentHarness: true }],
  ] as const)("%s", async (result, options) => {
    const test = fixture(options);
    const report = await test.run();
    expect(report.result).toBe(result);
    expect(test.query.mock.calls[0]).toEqual(["begin read only"]);
    expect(test.query.mock.calls.at(-1)).toEqual(["rollback"]);
    expect(test.release).toHaveBeenCalledOnce();
    if (result === "unexpected_database_or_role") expect(test.load).not.toHaveBeenCalled();
    expect(JSON.stringify(report)).not.toContain(input.partnerId);
  });

  it("redacts exception text", async () => {
    const test = fixture();
    test.load.mockRejectedValueOnce(new Error("private connection detail"));
    const report = await test.run();
    expect(report).toEqual({ result: "preflight_unavailable" });
  });
});
