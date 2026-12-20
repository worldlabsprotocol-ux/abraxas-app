import { describe, expect, it } from "vitest";
import { launchpadResponseForSandboxAuthorityBind } from "./institutionalBindLaunchpadError";

describe("launchpadResponseForSandboxAuthorityBind", () => {
  it("returns institutional code as public code instead of launchpad_not_configured", async () => {
    const res = launchpadResponseForSandboxAuthorityBind({
      ok: false,
      code: "institutional_authority_store_unavailable",
    });
    const body = (await res.json()) as { code?: string; error?: string };
    expect(body.code).toBe("institutional_authority_store_unavailable");
    expect(body.code).not.toBe("launchpad_not_configured");
  });
});