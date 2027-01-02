import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resolveWorkforceIdentity, workforceIdForGoogleSubject } from "./workforceIdentity";

const mocks = vi.hoisted(() => ({ session: vi.fn(), row: vi.fn() }));
vi.mock("@/lib/auth/browserSession", () => ({
  BROWSER_SESSION_COOKIE: "abraxas_browser_session",
  resolveBrowserSession: mocks.session,
}));
vi.mock("@/lib/persistence/admin", () => ({ requirePersistenceAdmin: () => ({
  from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.row }) }) }) }),
}) }));

const request = new NextRequest("https://example.test/api/admin/workforce", {
  headers: { cookie: "abraxas_browser_session=fixture" },
});
const subject = workforceIdForGoogleSubject("registered-google-subject");

describe("workforce identity binding", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("ABRAXAS_BROWSER_SESSION_SECRET", "dedicated-fixture-browser-session-secret");
    vi.stubEnv("ABRAXAS_SIGNING_KEY", "separate-fixture-signing-key");
    mocks.row.mockResolvedValue({ data: { oauth_sub: "registered-google-subject", email: "delegate@example.test" }, error: null });
  });

  it("requires the signed and registered Google identity to agree", async () => {
    mocks.session.mockResolvedValueOnce({ authMethod: "oauth", suiAddress: "0x1", googleWorkforceId: subject });
    expect(await resolveWorkforceIdentity(request)).toEqual({ id: subject, email: "delegate@example.test" });
    mocks.session.mockResolvedValueOnce({ authMethod: "oauth", suiAddress: "0x1", googleWorkforceId: workforceIdForGoogleSubject("other") });
    expect(await resolveWorkforceIdentity(request)).toBeNull();
  });

  it("denies wallets, OAuth cookies predating the binding, PINs, and bearer-only requests", async () => {
    mocks.session.mockResolvedValueOnce({ authMethod: "wallet", suiAddress: "0x1", googleWorkforceId: subject });
    expect(await resolveWorkforceIdentity(request)).toBeNull();
    mocks.session.mockResolvedValueOnce({ authMethod: "oauth", suiAddress: "0x1" });
    expect(await resolveWorkforceIdentity(request)).toBeNull();
    const legacy = new NextRequest("https://example.test/api/admin/workforce", {
      headers: { authorization: "Bearer fixture", "x-admin-pin": "1234" },
    });
    expect(await resolveWorkforceIdentity(legacy)).toBeNull();
    expect(mocks.row).not.toHaveBeenCalled();
  });
  it("fails closed when browser sessions share the issuer signing secret", async () => {
    vi.stubEnv("ABRAXAS_SIGNING_KEY", process.env.ABRAXAS_BROWSER_SESSION_SECRET);
    await expect(resolveWorkforceIdentity(request)).rejects.toThrow("workforce_session_unavailable");
    expect(mocks.session).not.toHaveBeenCalled();
  });
});
