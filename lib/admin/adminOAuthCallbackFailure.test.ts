import { describe, expect, it } from "vitest";
import { adminCallbackMessage, adminProviderFailure } from "./adminOAuthCallbackFailure";

describe("Admin OAuth callback feedback", () => {
  it("distinguishes declined provider flow from provider errors and absent callbacks", () => {
    expect(adminProviderFailure("#error=access_denied", "", false)).toBe("canceled");
    expect(adminProviderFailure("", "?error=access_denied", false)).toBe("canceled");
    expect(adminProviderFailure("#error=temporarily_unavailable", "", false)).toBe("provider");
    expect(adminProviderFailure("", "", false)).toBe("missing_token");
    expect(adminProviderFailure("", "", true)).toBeNull();
  });

  it("displays only fixed messages for trusted stage names", () => {
    expect(adminCallbackMessage("oauth_state")).toContain("could not be verified");
    expect(adminCallbackMessage("identity")).toContain("could not verify");
    expect(adminCallbackMessage("browser_session")).toContain("browser session");
    expect(adminCallbackMessage("untrusted error detail")).toBeNull();
    expect(adminCallbackMessage("__proto__")).toBeNull();
  });
});
