import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ account: vi.fn(), enroll: vi.fn() }));
vi.mock("@/lib/auth/accountSession", () => ({ requireAccountSession: mocks.account }));
vi.mock("@/lib/auth/nativeAccount/apiGate", () => ({ assertNativeAuthEnabled: () => null, mapNativeStoreError: () => null }));
vi.mock("@/lib/auth/nativeAccount/sandboxEnroll", () => ({ enrollSandboxForAccount: mocks.enroll }));
vi.mock("@/lib/partner/launchpad/apiHelpers", () => ({ enforceLaunchpadRateLimit: async () => null }));

function request(expected: string) {
  return POST(new NextRequest("https://example.test/api/sandbox/enroll", {
    method: "POST",
    body: JSON.stringify({ expected_account_id: expected, application_name: "Test application" }),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.account.mockResolvedValue({ ok: true, session: { accountId: "account-b" } });
  mocks.enroll.mockResolvedValue({ ok: true, partnerId: "tenant", application: { application_id: "app" } });
});

it("rejects setup if the signed-in account changed before submission", async () => {
  const response = await request("account-a");
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ ok: false, code: "account_session_changed" });
  expect(mocks.enroll).not.toHaveBeenCalled();
});

it("uses the live account for setup when the selection matches", async () => {
  const response = await request("account-b");
  expect(response.status).toBe(200);
  expect(mocks.enroll).toHaveBeenCalledWith(expect.objectContaining({ accountId: "account-b" }));
});

it("requires an authenticated account even with a matching identifier in the request", async () => {
  mocks.account.mockResolvedValueOnce({ ok: false });
  expect((await request("account-b")).status).toBe(401);
  expect(mocks.enroll).not.toHaveBeenCalled();
});

it("refuses Preview sandbox enrollment before reading an account or provisioning", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  try {
    const response = await request("account-b");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, code: "preview_execution_disabled" });
    expect(mocks.account).not.toHaveBeenCalled();
    expect(mocks.enroll).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});
