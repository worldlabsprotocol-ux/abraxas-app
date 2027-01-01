import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  application: vi.fn(),
  history: vi.fn(),
  limited: vi.fn(),
}));
vi.mock("@/lib/partner/launchpad/apiHelpers", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/partner/launchpad/apiHelpers")>(),
  requireLaunchpadSession: mocks.session,
  enforceLaunchpadTenantRateLimit: mocks.limited,
}));
vi.mock("@/lib/partner/launchpad/resolveLaunchpadApplication.server", () => ({
  getLaunchpadApplicationForPartner: mocks.application,
}));
vi.mock("@/lib/partner/launchpad/launchpadPersistence", () => ({
  launchpadUsesSovereignPostgres: () => true,
  launchpadUsesInstitutionalHarnessPostgres: () => false,
}));
vi.mock("@/lib/partner/trustExecution/loadTrustExecutionOutcomeReceipt", () => ({
  listCommittedCustomerReceipts: mocks.history,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ ok: true, session: { partnerId: "own-tenant", environment: "sandbox" } });
  mocks.application.mockResolvedValue({ id: "own-app", environment: "sandbox" });
  mocks.history.mockResolvedValue({ receipts: [], next_cursor: null });
});

function request(app: string, suffix = "") {
  return GET(new NextRequest(`https://example.test/api/launchpad/applications/${app}/activity?view=receipts${suffix}`), {
    params: { id: app },
  });
}

it("uses the authenticated tenant and resolved application with a bounded page", async () => {
  const response = await request("own-app", "&cursor=wsc_first&partner=other&limit=999");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.application).toHaveBeenCalledWith("own-app", "own-tenant");
  expect(mocks.history).toHaveBeenCalledWith({
    applicationId: "own-app", partnerId: "own-tenant", cursor: "wsc_first", limit: 20,
  });
});

it("rejects missing authority and cross-tenant applications before accessing receipts", async () => {
  mocks.session.mockResolvedValueOnce({ ok: false, response: new Response(null, { status: 401 }) });
  expect((await request("own-app")).status).toBe(401);
  mocks.application.mockResolvedValueOnce(null);
  expect((await request("other-app")).status).toBe(404);
  mocks.application.mockResolvedValueOnce({ id: "live-app", environment: "production" });
  expect((await request("live-app")).status).toBe(404);
  expect(mocks.history).not.toHaveBeenCalled();
});

it("rejects malformed cursors and redacts receipt store failures", async () => {
  expect((await request("own-app", "&cursor=%20bad")).status).toBe(400);
  expect(mocks.history).not.toHaveBeenCalled();
  mocks.history.mockRejectedValueOnce(new Error("private database diagnostics"));
  const response = await request("own-app");
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("private database diagnostics");
});
