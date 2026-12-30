import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const { findApplication, resolveKey, loadJourney, requireSupabase } = vi.hoisted(() => ({
  findApplication: vi.fn(),
  resolveKey: vi.fn(),
  loadJourney: vi.fn(),
  requireSupabase: vi.fn(),
}));

vi.mock("@/lib/partner/launchpad/apiHelpers", () => ({
  requireLaunchpadSession: async () => ({ ok: true, session: { partnerId: "tenant-a" } }),
  enforceLaunchpadTenantRateLimit: async () => null,
  launchpadError: (_code: string, status: number) => new Response(null, { status }),
  launchpadJson: (body: unknown) => Response.json(body),
}));
vi.mock("@/lib/partner/launchpad/resolveLaunchpadApplication.server", () => ({
  getLaunchpadApplicationForPartner: findApplication,
}));
vi.mock("@/lib/partner/launchpad/launchpadPersistence", () => ({
  launchpadUsesSovereignPostgres: () => true,
}));
vi.mock("@/lib/partner/launchpad/sovereign/launchpadPgStore", () => ({
  pgResolvePartnerApiKeyForAuditorCredential: resolveKey,
}));
vi.mock("@/lib/partner/launchpad/merchantJourney/load", () => ({
  loadMerchantJourneyForApplication: loadJourney,
}));
vi.mock("@/lib/supabase/admin", () => ({ requireSupabaseAdmin: requireSupabase }));

import { GET } from "./route";

describe("Launchpad merchant journey with sovereign PostgreSQL", () => {
  const request = new NextRequest("https://example.test/api/launchpad/applications/app-a/merchant-journey");
  const context = { params: { id: "app-a" } };

  it.each(["active", "revoked", "missing", "partner_mismatch", "unavailable"])(
    "uses the tenant-scoped PostgreSQL key when the disposition is %s",
    async (disposition) => {
      const active = disposition === "active";
      findApplication.mockResolvedValue({ id: "app-a", partner_id: "tenant-a", api_key_id: "key-a", environment: "sandbox" });
      resolveKey.mockResolvedValue({ ok: active, disposition });
      loadJourney.mockResolvedValue({ input: { activeSandboxKey: active }, integration: {} });

      const response = await GET(request, context);

      expect(response.status).toBe(200);
      expect(findApplication).toHaveBeenCalledWith("app-a", "tenant-a");
      expect(resolveKey).toHaveBeenCalledWith({ keyId: "key-a", expectedPartnerId: "tenant-a" });
      expect((await response.json()).evidence.active_sandbox_key).toBe(active);
      expect(requireSupabase).not.toHaveBeenCalled();
    },
  );

  it("denies an application outside the operator's tenant before inspecting keys", async () => {
    resolveKey.mockClear();
    findApplication.mockResolvedValue(null);
    expect((await GET(request, context)).status).toBe(404);
    expect(resolveKey).not.toHaveBeenCalled();
  });
});
