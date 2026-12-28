// FILE: lib/partner/launchpad/launchpadApiRoutes.test.ts

import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { resetLaunchpadRateLimitStoreForTests } from "@/lib/partner/launchpad/rateLimit";

const resolvePartnerConsoleSessionMock = vi.fn();
const requireSupabaseAdminMock = vi.fn();
const buildWorkspaceMock = vi.fn();
const pccAvailabilityMock = vi.fn();
const provisionMock = vi.fn();
vi.mock("@/lib/partner/launchpad/provisionSandbox", () => ({
  provisionLaunchpadSandbox: (...args: unknown[]) => provisionMock(...args),
}));
vi.mock("@/lib/partner/trustExecution/bindSandboxInstitutionalAuthority", () => ({
  mirrorInstitutionalAuthorityAfterProvision: async () => ({ ok: false }),
}));

vi.mock("@/lib/partner/launchpad/partnerConsoleSession", () => ({
  resolvePartnerConsoleSession: (...args: unknown[]) => resolvePartnerConsoleSessionMock(...args),
  requirePartnerConsoleSession: async (req: NextRequest) => {
    const session = await resolvePartnerConsoleSessionMock(req);
    if (!session) return { ok: false, error: "Partner console sign in required", status: 401 };
    return { ok: true, session };
  },
}));

vi.mock("@/lib/partner/launchpad/workspaceView.server", () => ({
  buildLaunchpadWorkspaceView: (...args: unknown[]) => buildWorkspaceMock(...args),
}));

vi.mock("@/lib/partner/launchpad/policyChangeControlAvailability", async () => {
  const actual = await vi.importActual<typeof import("@/lib/partner/launchpad/policyChangeControlAvailability")>(
    "@/lib/partner/launchpad/policyChangeControlAvailability",
  );
  return {
    ...actual,
    resolvePolicyChangeControlUiAvailability: (...args: unknown[]) => pccAvailabilityMock(...args),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  requireSupabaseAdmin: () => requireSupabaseAdminMock(),
  getSupabaseAdmin: () => null,
}));

describe("launchpad API authorization boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLaunchpadRateLimitStoreForTests();
    resolvePartnerConsoleSessionMock.mockResolvedValue(null);
    buildWorkspaceMock.mockResolvedValue({ partner_id: "acme", applications: [] });
    pccAvailabilityMock.mockResolvedValue(false);
  });

  it("GET /api/launchpad/applications returns 401 without session", async () => {
    const { GET } = await import("@/app/api/launchpad/applications/route");
    const res = await GET(new NextRequest("http://localhost/api/launchpad/applications"));
    expect(res.status).toBe(401);
  });

  it("GET /api/launchpad/applications returns workspace for authenticated partner", async () => {
    resolvePartnerConsoleSessionMock.mockResolvedValue({
      partnerId: "acme",
      apiKeyId: "key-1",
      environment: "sandbox",
    });
    const { GET } = await import("@/app/api/launchpad/applications/route");
    const res = await GET(new NextRequest("http://localhost/api/launchpad/applications", {
      headers: { cookie: "abraxas_partner_console_session=test" },
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(buildWorkspaceMock).toHaveBeenCalledWith("acme");
  });

  it("includes policy_change_control_available=false for Production-style missing schema", async () => {
    resolvePartnerConsoleSessionMock.mockResolvedValue({
      partnerId: "acme",
      apiKeyId: "key-1",
      environment: "sandbox",
    });
    pccAvailabilityMock.mockResolvedValue(false);
    const { GET } = await import("@/app/api/launchpad/applications/route");
    const res = await GET(new NextRequest("http://localhost/api/launchpad/applications", {
      headers: { cookie: "abraxas_partner_console_session=test" },
    }));
    const body = await res.json();
    expect(body.workspace.policy_change_control_available).toBe(false);
  });

  it("POST /api/launchpad/applications denies production self-service", async () => {
    resolvePartnerConsoleSessionMock.mockResolvedValue({
      partnerId: "acme",
      apiKeyId: "key-1",
      environment: "sandbox",
    });
    const { POST } = await import("@/app/api/launchpad/applications/route");
    const res = await POST(new NextRequest("http://localhost/api/launchpad/applications", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "abraxas_partner_console_session=test" },
      body: JSON.stringify({
        application_name: "Live",
        partner_id: "acme",
        policy_template_id: "age_21_retail",
        return_url: "https://shop.example.com/callback",
        environment: "production",
      }),
    }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("production_denied");
  });

  it("includes policy_change_control_available=true for DEMO-style present schema", async () => {
    resolvePartnerConsoleSessionMock.mockResolvedValue({
      partnerId: "acme",
      apiKeyId: "key-1",
      environment: "sandbox",
    });
    pccAvailabilityMock.mockResolvedValue(true);
    const { GET } = await import("@/app/api/launchpad/applications/route");
    const res = await GET(new NextRequest("http://localhost/api/launchpad/applications", {
      headers: { cookie: "abraxas_partner_console_session=test" },
    }));
    const body = await res.json();
    expect(body.workspace.policy_change_control_available).toBe(true);
  });
  it("rejects missing, operator-only, and cross-tenant sessions before provisioning", async () => {
    const { POST } = await import("@/app/api/launchpad/applications/route");
    const request = (partner: string) => new NextRequest("http://localhost/api/launchpad/applications", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ partner_id: partner, application_name: "Sandbox" }),
    });
    expect((await POST(request("acme"))).status).toBe(401);
    resolvePartnerConsoleSessionMock.mockResolvedValue({ partnerId: "acme", authKind: "account", accountId: "fixture", membershipRole: "operator" });
    expect((await POST(request("acme"))).status).toBe(403);
    resolvePartnerConsoleSessionMock.mockResolvedValue({ partnerId: "acme", authKind: "account", accountId: "fixture", membershipRole: "admin" });
    expect((await POST(request("other"))).status).toBe(403);
    expect(provisionMock).not.toHaveBeenCalled();
  });

  it("provisions under the live administrator tenant and preserves its account session", async () => {
    resolvePartnerConsoleSessionMock.mockResolvedValue({ partnerId: "acme", authKind: "account", accountId: "fixture", membershipRole: "admin" });
    provisionMock.mockResolvedValueOnce({
      ok: true, idempotencyReplay: false, apiKey: "fixture-one-time-key",
      result: { application_id: "fixture-app", partner_id: "acme", api_key_id: "fixture-key-id" },
    });
    const { GET, POST } = await import("@/app/api/launchpad/applications/route");
    const url = "http://localhost/api/launchpad/applications";
    expect((await (await GET(new NextRequest(url))).json()).workspace.can_create_application).toBe(true);
    const response = await POST(new NextRequest(url, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ application_name: "Sandbox" }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ application: { partner_id: "acme" }, api_key: "fixture-one-time-key" });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(provisionMock).toHaveBeenCalledWith(expect.objectContaining({ partnerId: "acme" }));
  });
});
