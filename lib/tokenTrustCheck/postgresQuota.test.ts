import { rootCertificates } from "node:tls";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pool: vi.fn(),
  connect: vi.fn(),
  query: vi.fn(),
  release: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("pg", () => ({ Pool: mocks.pool }));

const url = "postgresql://role:fake-password@localhost:5432/postgres";

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("TOKEN_TRUST_CHECK_QUOTA_CA_PEM", "");
  mocks.pool.mockImplementation(function () {
    return { connect: mocks.connect, on: vi.fn() };
  });
  mocks.connect.mockResolvedValue({ query: mocks.query, release: mocks.release });
  mocks.query.mockResolvedValue({ rows: [{ allowed: true, retry_after_sec: 0 }] });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("PostgreSQL quota adapter", () => {
  it("trusts the supplied CA with certificate verification and preserves quota decisions", async () => {
    const ca = rootCertificates[0];
    vi.stubEnv("TOKEN_TRUST_CHECK_QUOTA_CA_PEM", ca);
    const { reservePostgresTokenAssessment } = await import("./postgresQuota");
    await expect(reservePostgresTokenAssessment(url)).resolves.toEqual({ allowed: true, retryAfterSec: 0 });
    expect(mocks.pool).toHaveBeenCalledWith(expect.objectContaining({ ssl: { ca, rejectUnauthorized: true } }));
    expect(mocks.query).toHaveBeenCalledWith("SELECT allowed, retry_after_sec FROM token_trust_quota.reserve()");
    mocks.query.mockResolvedValueOnce({ rows: [{ allowed: false, retry_after_sec: 15 }] });
    await expect(reservePostgresTokenAssessment(url)).resolves.toEqual({ allowed: false, retryAfterSec: 15 });
    expect(mocks.pool).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledWith(false);
  });

  it.each([
    ["TOKEN_TRUST_CHECK_QUOTA_CA_PEM", "invalid CA", url],
    ["TOKEN_TRUST_CHECK_QUOTA_CA_PEM", "", url + "?sslmode=disable"],
  ])("rejects unsafe configuration before connecting", async (key, value, connectionString) => {
    vi.stubEnv(key, value);
    const { reservePostgresTokenAssessment } = await import("./postgresQuota");
    await expect(reservePostgresTokenAssessment(connectionString)).rejects.toThrow("quota unavailable");
    expect(mocks.pool).not.toHaveBeenCalled();
  });

  it.each([
    ["connect", "SELF_SIGNED_CERT_IN_CHAIN", "tls"],
    ["connect", "28P01", "authentication"],
    ["connect", "ENOTFOUND", "connection"],
    ["connect", "ETIMEDOUT", "timeout"],
    ["query", "42501", "permission"],
    ["query", "42883", "sql"],
    ["query", "57014", "timeout"],
  ])("reports a sanitized category for %s failure %s", async (stage, code, category) => {
    mocks[stage as "connect" | "query"].mockRejectedValueOnce(Object.assign(new Error(url), { code }));
    const { reservePostgresTokenAssessment } = await import("./postgresQuota");
    await expect(reservePostgresTokenAssessment(url)).rejects.toThrow(/^PostgreSQL token assessment quota unavailable$/);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), { stage, category });
    if (stage === "query") expect(mocks.release).toHaveBeenCalledWith(true);
    else expect(mocks.query).not.toHaveBeenCalled();
  });

  it("fails closed on an invalid database response", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ allowed: true, retry_after_sec: 10 }] });
    const { reservePostgresTokenAssessment } = await import("./postgresQuota");
    await expect(reservePostgresTokenAssessment(url)).rejects.toThrow("quota unavailable");
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), { stage: "response", category: "response" });
  });
});
