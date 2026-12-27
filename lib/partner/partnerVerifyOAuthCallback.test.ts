// FILE: lib/partner/partnerVerifyOAuthCallback.test.ts

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockComplete = vi.fn();
const mockResolveVerified = vi.fn();
const mockEnsureReady = vi.fn();
const mockLoadSession = vi.fn();
const mockParseToken = vi.fn();
const mockClearLogin = vi.fn();
const mockClearStale = vi.fn();
const mockClearResume = vi.fn();

vi.mock("@/lib/sui/zklogin/completeLogin", () => ({
  completeGoogleZkLogin: (...args: unknown[]) => mockComplete(...args),
  resolveVerifiedLoginMode: (...args: unknown[]) => mockResolveVerified(...args),
}));

vi.mock("@/lib/auth/ensureBrowserSession", () => ({
  ensureBrowserSessionReady: (...args: unknown[]) => mockEnsureReady(...args),
}));

vi.mock("@/lib/sui/zklogin/session", () => ({
  loadUserSession: () => mockLoadSession(),
  parseIdTokenFromCallbackHash: (...args: unknown[]) => mockParseToken(...args),
}));

vi.mock("@/lib/partner/partnerVerifyResume", () => ({
  clearPartnerVerifyResume: () => mockClearResume(),
}));

vi.mock("@/lib/sui/zklogin/loginInFlight", () => ({
  clearLoginInFlight: () => mockClearLogin(),
  clearStaleLoginInFlight: () => mockClearStale(),
}));

describe("completePartnerVerifyOAuthCallback", () => {
  let completePartnerVerifyOAuthCallback: typeof import("./partnerVerifyOAuthCallback").completePartnerVerifyOAuthCallback;

  beforeAll(async () => {
    ({ completePartnerVerifyOAuthCallback } = await import("./partnerVerifyOAuthCallback"));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadSession.mockReturnValue(null);
    mockParseToken.mockReturnValue("id-token");
    mockResolveVerified.mockResolvedValue({ mode: "canonical", continue_path: null });
    mockComplete.mockResolvedValue({ suiAddress: "0xabc" });
    mockEnsureReady.mockResolvedValue({ ok: true });
  });

  it("awaits browser session before activating continuation", async () => {
    const order: string[] = [];
    mockEnsureReady.mockImplementation(async () => {
      order.push("browser_session");
      return { ok: true };
    });
    global.fetch = vi.fn().mockImplementation(async () => {
      order.push("activate");
      return new Response(JSON.stringify({
        ok: true,
        issuedReceipt: false,
        continuePath: "/partner/continue?verify_request=vr-1",
      }), { status: 200 });
    }) as typeof fetch;

    const result = await completePartnerVerifyOAuthCallback("#id_token=test");

    expect(order).toEqual(["browser_session", "activate"]);
    expect(result.redirectPath).toBe(
      "/partner/continue?verify_request=vr-1",
    );
    expect(result.redirectPath).not.toContain("return");
    expect(mockClearLogin).toHaveBeenCalled();
  });

  it("returns to signed Admin destination without activating a partner continuation", async () => {
    mockResolveVerified.mockResolvedValue({ mode: "canonical", continue_path: "/admin/partners?tab=account-recovery" });
    global.fetch = vi.fn() as typeof fetch;
    const result = await completePartnerVerifyOAuthCallback("#id_token=test");
    expect(mockEnsureReady).toHaveBeenCalledWith("0xabc");
    expect(result.redirectPath).toBe("/admin/partners?tab=account-recovery");
    expect(mockClearResume).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each(["oauth_state", "identity", "browser_session"] as const)("preserves the failed %s boundary", async (stage) => {
    const observe = vi.fn();
    if (stage === "oauth_state") mockResolveVerified.mockRejectedValueOnce(new Error("state"));
    if (stage === "identity") mockComplete.mockRejectedValueOnce(new Error("identity"));
    if (stage === "browser_session") mockEnsureReady.mockResolvedValueOnce({ ok: false });

    await expect(completePartnerVerifyOAuthCallback("#id_token=test", observe)).rejects.toThrow();
    expect(observe).toHaveBeenLastCalledWith(stage);
  });

  it("does not activate when browser session is not ready", async () => {
    mockEnsureReady.mockResolvedValue({ ok: false, error: "failed" });
    global.fetch = vi.fn() as typeof fetch;

    await expect(completePartnerVerifyOAuthCallback("#id_token=test")).rejects.toThrow();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(mockClearLogin).toHaveBeenCalled();
  });

  it("returns partner continue path from OAuth state when activate is unavailable", async () => {
    mockResolveVerified.mockResolvedValue({
      mode: "canonical",
      continue_path: "/partner/continue?verify_request=vr_oauthresume01",
    });
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: false,
      code: "missing",
    }), { status: 404 })) as typeof fetch;

    const result = await completePartnerVerifyOAuthCallback("#id_token=test");
    expect(result.redirectPath).toBe("/partner/continue?verify_request=vr_oauthresume01");
  });

  it("returns allowlisted holder continue path when partner resume is unavailable", async () => {
    mockResolveVerified.mockResolvedValue({
      mode: "canonical",
      continue_path: "/cielo/verified-rate",
    });
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: false,
      code: "missing",
    }), { status: 404 })) as typeof fetch;

    const result = await completePartnerVerifyOAuthCallback("#id_token=test");
    expect(result.redirectPath).toBe("/cielo/verified-rate");
    expect(mockComplete).toHaveBeenCalledWith("id-token", {
      callbackHash: "#id_token=test",
      verifiedMode: "canonical",
    });
  });

  it("falls back to Passport without issuing a receipt when activate cannot run", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: false,
      code: "missing",
    }), { status: 404 })) as typeof fetch;

    const result = await completePartnerVerifyOAuthCallback("#id_token=test");
    expect(result.redirectPath).toBe("/passport?signed_in=1");
  });

  it("ignores activate payloads that are not restorable continue paths", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: true,
      issuedReceipt: false,
      continuePath: "https://evil.example/partner/continue",
    }), { status: 200 })) as typeof fetch;

    const result = await completePartnerVerifyOAuthCallback("#id_token=test");
    expect(result.redirectPath).toBe("/passport?signed_in=1");
  });

  it("falls back to Passport when the continuation store is unavailable and never issues a receipt", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: false,
      code: "continuation_store_unavailable",
    }), { status: 503 })) as typeof fetch;

    const result = await completePartnerVerifyOAuthCallback("#id_token=test");
    expect(result.redirectPath).toBe("/passport?signed_in=1");
    expect(result.redirectPath).not.toContain("return");
    expect(result.redirectPath).not.toContain("receipt");
  });

  it("never treats callback query parameters as resume state", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: true,
      issuedReceipt: false,
      continuePath: "/partner/continue?verify_request=vr-1",
    }), { status: 200 })) as typeof fetch;

    await completePartnerVerifyOAuthCallback("#id_token=test&partner_id=attacker&return_url=https://evil.example");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/v1/partner-verify/resume/activate",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse((global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body as string);
    expect(body).toEqual({});
  });
});
