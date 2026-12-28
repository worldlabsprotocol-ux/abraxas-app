import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({ identity: vi.fn(), rpc: vi.fn(), health: vi.fn() }));
vi.mock("@/lib/admin/workforceIdentity", () => ({ resolveWorkforceIdentity: mocks.identity }));
vi.mock("@/lib/persistence/admin", () => ({ requirePersistenceAdmin: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/partner/partnerFlowHealth", () => ({ buildPartnerFlowHealthReport: mocks.health }));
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
  it("permits aggregate operations monitoring and denies it after the live role is removed", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ok: true, role: "operations" }, error: null });
    mocks.health.mockResolvedValueOnce({
      window_hours: 24, generated_at: "2026-12-04T12:00:00Z",
      sources: { partner_api_usage: true },
      rate_limit: { backend: "internal" },
      telemetry: { total_requests: 9, error_total: 2, rate_limited_total: 1, audit_persistence_failures: 0,
        by_endpoint: [{ partner_ids: ["sensitive-tenant"], policy_ids: ["sensitive-policy"] }] },
    });
    const result = await GET(request("?view=operations"));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({
      ok: true, window_hours: 24, generated_at: "2026-12-04T12:00:00Z", observed_usage: "durable_sample",
      requests: 9, errors: 2, rate_limited: 1, audit_persistence_failures: 0,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("abraxas_workforce", expect.objectContaining({ p_actor: actor, p_action: "overview" }));

    for (const role of [null, "security", "auditor"]) {
      mocks.rpc.mockResolvedValueOnce({ data: { ok: true, role }, error: null });
      expect((await GET(request("?view=operations"))).status).toBe(403);
    }
    expect(mocks.health).toHaveBeenCalledTimes(1);
  });
  it("binds succession to the authenticated workforce actor and rejects unknown recovery mutations", async () => {
    const id = "a1fb4988-d84c-4657-a199-6883f54981b3";
    expect((await POST(request("", { action: "ownership_complete", invitation: id, actor: target }))).status).toBe(200);
    expect(mocks.rpc).toHaveBeenLastCalledWith("abraxas_workforce_handover", {
      p_actor: actor, p_action: "complete", p_target: null, p_id: id,
    });
    expect((await POST(request("", { action: "recovery_complete", invitation: id }))).status).toBe(400);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("sends evidence references only into company recovery intake", async () => {
    expect((await POST(request("", { action: "recovery_submit", target: "CASE-123", scope: "customer" }))).status).toBe(200);
    expect(mocks.rpc).toHaveBeenLastCalledWith("abraxas_owner_recovery_intake", {
      p_actor: actor, p_scope: "company", p_tenant: "company", p_action: "submit", p_ref: "CASE-123", p_id: null,
    });
  });
});
