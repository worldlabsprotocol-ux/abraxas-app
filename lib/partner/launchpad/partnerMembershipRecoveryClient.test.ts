import { afterEach, expect, it, vi } from "vitest";
import {
  fetchPartnerMembershipRecoveryPreview,
  requestPartnerMembershipRecoveryAttestation,
} from "./partnerMembershipRecoveryClient";

const input = { applicationId: "app", partnerId: "partner" };
afterEach(() => vi.unstubAllGlobals());

it("handles the unavailable recovery backend for preview and submission", async () => {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ error: "recovery_unavailable" }, { status: 503 })));
  for (const request of [fetchPartnerMembershipRecoveryPreview, requestPartnerMembershipRecoveryAttestation]) {
    await expect(request(input)).resolves.toEqual({ ok: false, status: 503, error: "recovery_unavailable" });
  }
});

it("retains an expired-session rejection", async () => {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ error: "native_account_session_required" }, { status: 401 })));
  await expect(requestPartnerMembershipRecoveryAttestation(input)).resolves.toMatchObject({ ok: false, status: 401 });
});

it.each([500, 200])("treats a non-JSON response with status %i as unconfirmed", async (status) => {
  vi.stubGlobal("fetch", () => Promise.resolve(new Response("<html>error</html>", { status })));
  await expect(requestPartnerMembershipRecoveryAttestation(input)).resolves.toMatchObject({ ok: false, error: "recovery_result_unknown" });
});

it("makes one POST when the connection is interrupted", async () => {
  const fetchMock = vi.fn().mockRejectedValue(new TypeError("network error"));
  vi.stubGlobal("fetch", fetchMock);
  await expect(requestPartnerMembershipRecoveryAttestation(input)).rejects.toThrow("network error");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("accepts a complete attestation bound to the requested application and partner", async () => {
  const result = { ok: true, account_id: "account", application_id: "app", partner_id: "partner", attestation_id: "id", recovery_attestation: "fixture", expires_at: "2030-01-01T00:00:00Z" };
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json(result)));
  await expect(requestPartnerMembershipRecoveryAttestation(input)).resolves.toEqual(result);
  await expect(requestPartnerMembershipRecoveryAttestation({ ...input, applicationId: "other" })).resolves.toMatchObject({ ok: false, error: "recovery_result_unknown" });
});
