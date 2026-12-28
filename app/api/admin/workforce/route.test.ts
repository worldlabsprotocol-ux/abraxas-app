import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({ identity: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/admin/workforceIdentity", () => ({ resolveWorkforceIdentity: mocks.identity }));
vi.mock("@/lib/persistence/admin", () => ({ requirePersistenceAdmin: () => ({ rpc: mocks.rpc }) }));
const actor = "staff_" + "a".repeat(64);
const target = "staff_" + "b".repeat(64);
const origin = "https://example.test";

function request(path = "", body?: object, requestOrigin = origin) {
  return new NextRequest(origin + "/api/admin/workforce" + path, body ? {
    method: "POST",
    headers: { "content-type": "application/json", origin: requestOrigin },
    body: JSON.stringify(body),
  } : undefined);
}

describe("scoped workforce route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.identity.mockResolvedValue({ id: actor, email: null });
    mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  });

  it("does not treat a Google identity as a workforce role", async () => {
    const entrance = await GET(request("?view=access"));
    expect(await entrance.json()).toEqual({ authorized: true, strict: true, method: "email", reason: "authorized" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValueOnce({ data: { ok: false, code: "denied" }, error: null });
    expect((await GET(request("?view=audit"))).status).toBe(403);
    expect(mocks.rpc).toHaveBeenCalledWith("abraxas_workforce", expect.objectContaining({ p_actor: actor, p_action: "audit" }));
  });

  it("rejects missing verified identity, cross-origin writes, owner grants, and unconfirmed changes", async () => {
    expect((await POST(request("", { action: "invite", target, role: "owner", confirmed: true }))).status).toBe(400);
    expect((await POST(request("", { action: "revoke", target }))).status).toBe(400);
    expect((await POST(request("", { action: "revoke", target, confirmed: true }, "https://elsewhere.test"))).status).toBe(403);
    mocks.identity.mockResolvedValueOnce(null);
    expect((await POST(request("", { action: "revoke", target, confirmed: true }))).status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("uses the verified actor and returns private no-store responses", async () => {
    const response = await POST(request("", { action: "invite", target, role: "administrator", confirmed: true, actor: target }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.rpc).toHaveBeenCalledWith("abraxas_workforce", {
      p_actor: actor, p_action: "invite", p_target: target, p_role: "administrator", p_invite: null,
    });
  });
});
