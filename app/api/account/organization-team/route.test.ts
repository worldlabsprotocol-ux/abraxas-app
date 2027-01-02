import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/auth/accountSession", () => ({ requireAccountSession: mocks.session }));
vi.mock("@/lib/auth/nativeAccount/apiGate", () => ({ assertNativeAuthEnabled: () => null }));
vi.mock("@/lib/auth/nativeAccount/featureFlag", () => ({ nativeAccountMemoryStoreEnabled: () => false }));
vi.mock("@/lib/persistence/nativeAccountPg", () => ({ isNativeAccountDirectPostgresEnabled: () => false }));
vi.mock("@/lib/persistence/admin", () => ({ requirePersistenceAdmin: () => ({ rpc: mocks.rpc }) }));

const origin = "https://abraxas.example";
const actor = "abx_ac_" + "a".repeat(32);
const invite = { action: "invite", partner: "test-tenant", target: "abx_ac_" + "b".repeat(32), role: "admin" };

function post(payload: unknown, requestOrigin = origin) {
  return POST(new NextRequest(origin + "/api/account/organization-team", {
    method: "POST",
    headers: { origin: requestOrigin, "content-type": "application/json" },
    body: JSON.stringify(payload),
  }));
}

describe("organization team API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ ok: true, session: { accountId: actor } });
    mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  });

  it("uses the authenticated native actor and ignores submitted actor fields", async () => {
    expect((await post({ ...invite, p_actor: invite.target })).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("abraxas_partner_team", {
      p_actor: actor, p_action: "invite", p_partner: invite.partner,
      p_target: invite.target, p_role: "admin", p_invite: null,
    });
  });

  it("rejects cross-origin, owner assignment and absent native session", async () => {
    expect((await post(invite, "https://elsewhere.example")).status).toBe(403);
    expect((await post({ ...invite, role: "owner" })).status).toBe(400);
    mocks.session.mockResolvedValue({ ok: false });
    const response = await post(invite);
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns safe failure states for denial and transport errors", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ok: false, code: "denied" }, error: null });
    expect((await post(invite)).status).toBe(403);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { detail: "internal" } });
    const response = await GET(new NextRequest(origin + "/api/account/organization-team"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, code: "team_unavailable" });
  });
});

it("passes decline to the existing team authority using only the signed-in recipient", async () => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ ok: true, session: { accountId: actor } });
  mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  const invitation = "b4fa0172-077e-4dd3-94bf-7e03fd6d4aad";
  const body = { action: "decline", partner: invite.partner, invitation, target: invite.target, role: "owner" };
  expect((await post(body)).status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledWith("abraxas_partner_team", {
    p_actor: actor, p_action: "decline", p_partner: invite.partner,
    p_target: null, p_role: null, p_invite: invitation,
  });
});
