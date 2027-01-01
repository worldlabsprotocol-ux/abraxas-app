import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(), readiness: vi.fn(), writer: vi.fn(), authGate: vi.fn(),
  memory: vi.fn(), direct: vi.fn(), persistence: vi.fn(),
}));
vi.mock("@/lib/adminAuth", () => ({ resolveStrictProductionAdminAccess: mocks.admin }));
vi.mock("@/lib/persistence/boundary/sovereignStagingPg.runtime", () => ({ getSovereignStagingPgPool: mocks.readiness }));
vi.mock("@/lib/persistence/pgPool", () => ({ getAbraxasPgPool: mocks.writer }));
vi.mock("@/lib/auth/nativeAccount/apiGate", () => ({ assertNativeAuthEnabled: mocks.authGate }));
vi.mock("@/lib/auth/nativeAccount/featureFlag", () => ({ nativeAccountMemoryStoreEnabled: mocks.memory }));
vi.mock("@/lib/persistence/nativeAccountPg", () => ({ isNativeAccountDirectPostgresEnabled: mocks.direct }));
vi.mock("@/lib/persistence/admin", () => ({ requirePersistenceAdmin: mocks.persistence }));

const request = () => new NextRequest("https://example.test/api/admin/launchpad-runtime-diagnostic?sql=ignored");

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("ABRAXAS_LAUNCHPAD_DIAGNOSTIC", "1");
  mocks.admin.mockResolvedValue({ authorized: true });
  mocks.authGate.mockReturnValue(null);
  mocks.memory.mockReturnValue(false);
  mocks.direct.mockReturnValue(true);
});
afterEach(() => vi.unstubAllEnvs());

describe("temporary Launchpad runtime diagnostic", () => {
  it.each([["production", undefined], ["production", ""], ["preview", "1"]])("is unavailable in %s with switch %s", async (env, flag) => {
    vi.stubEnv("VERCEL_ENV", env);
    vi.stubEnv("ABRAXAS_LAUNCHPAD_DIAGNOSTIC", flag);
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.admin).not.toHaveBeenCalled();
    expect(mocks.readiness).not.toHaveBeenCalled();
    expect(mocks.writer).not.toHaveBeenCalled();
  });

  it.each([["no_session", 401], ["email_not_allowlisted", 403]])("denies %s before touching either pool", async (reason, status) => {
    mocks.admin.mockResolvedValue({ authorized: false, reason });
    const response = await GET(request());
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.readiness).not.toHaveBeenCalled();
    expect(mocks.writer).not.toHaveBeenCalled();
    expect(mocks.persistence).not.toHaveBeenCalled();
  });

  it("fails closed when strict authorization cannot be established", async () => {
    mocks.admin.mockRejectedValue(new Error("private auth details"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "authorization_unavailable" });
    expect(mocks.readiness).not.toHaveBeenCalled();
  });

  it("uses fixed reads, reports each pool separately, and allowlists output", async () => {
    const row = { database: "institutional", role: "reader", name: "partner_launchpad_usage_events", connection: "private-dsn" };
    const read = vi.fn().mockResolvedValue({ rows: [row] });
    const write = vi.fn().mockResolvedValueOnce({ rows: [{ ...row, role: "writer" }] })
      .mockResolvedValueOnce({ rows: [{ tables_present: true, readable: true, writable: true, challenge_rpc: true, account_id: "private-account" }] });
    mocks.readiness.mockReturnValue({ query: read });
    mocks.writer.mockReturnValue({ query: write });
    const response = await GET(request());
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const result = await response.json();
    expect(result.readiness.relations[0].role).toBe("reader");
    expect(result.writer.relations[0].role).toBe("writer");
    expect(result.harness_writer.relations[0].role).toBe("reader");
    expect(result.writer_binding).toBe("institutional_readiness_pool");
    expect(result.native_storage).toEqual({
      status: "checked", backend: "postgres", tables_present: true, tables_readable: true,
      tables_insertable: true, challenge_rpc_executable: true,
    });
    expect(JSON.stringify(result)).not.toMatch(/private-dsn|private-account/);
    expect(read.mock.calls[0]).toEqual(write.mock.calls[0]);
    for (const [sql] of [...read.mock.calls, ...write.mock.calls]) {
      expect(sql.trimStart()).toMatch(/^SELECT /);
      expect(sql).not.toContain("ignored");
    }
  });

  it("redacts resolver and query errors without hiding an independent result", async () => {
    mocks.readiness.mockImplementation(() => { throw new Error("private-dsn"); });
    mocks.writer.mockReturnValue({
      query: vi.fn().mockRejectedValueOnce(new Error("private-query"))
        .mockResolvedValueOnce({ rows: [{ tables_present: true, readable: true, writable: false, challenge_rpc: false }] }),
    });
    const response = await GET(request());
    const result = await response.json();
    expect(result.readiness).toEqual({ status: "query_failed" });
    expect(result.writer).toEqual({ status: "query_failed" });
    expect(result.native_storage.tables_insertable).toBe(false);
    expect(JSON.stringify(result)).not.toMatch(/private-dsn|private-query/);
  });

  it("reports native table privileges as unavailable if a required table is missing", async () => {
    mocks.writer.mockReturnValue({
      query: vi.fn().mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ tables_present: false, readable: true, writable: true, challenge_rpc: true }] }),
    });
    const response = await GET(request());
    expect((await response.json()).native_storage).toMatchObject({
      tables_present: false, tables_readable: false, tables_insertable: false,
    });
  });

  it("uses zero-row HEAD reads for PostgREST and reports the verification limit", async () => {
    mocks.direct.mockReturnValue(false);
    const limit = vi.fn().mockResolvedValue({ error: null });
    const select = vi.fn(() => ({ limit }));
    mocks.persistence.mockReturnValue({ from: vi.fn(() => ({ select })) });
    const response = await GET(request());
    expect((await response.json()).native_storage).toEqual({
      status: "read_check_only", backend: "postgrest", tables_readable: true,
    });
    expect(select).toHaveBeenCalledTimes(4);
    expect(select).toHaveBeenCalledWith("*", { head: true });
    expect(limit).toHaveBeenCalledWith(0);
  });
});
