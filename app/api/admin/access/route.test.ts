import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ strict: vi.fn(), fallback: vi.fn() }));
vi.mock("@/lib/adminAuth", () => ({
  resolveStrictProductionAdminAccess: mocks.strict,
  resolveAdminAccess: mocks.fallback,
  shouldEnforceStrictProductionAdminAccess: () => false,
}));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("uses strict authorization for Production status even when a reviewer PIN is provided", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  mocks.strict.mockResolvedValue({ authorized: false, reason: "no_session", method: null });
  const response = await GET(new NextRequest("https://abraxasworld.xyz/api/admin/access", {
    headers: { "x-admin-pin": "fixture-pin" },
  }));
  expect(await response.json()).toMatchObject({ authorized: false, strict: true });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.fallback).not.toHaveBeenCalled();
});
