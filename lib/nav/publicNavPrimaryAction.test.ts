import { describe, expect, it } from "vitest";
import { resolvePublicNavPrimaryAction } from "./publicNavPrimaryAction";

describe("resolvePublicNavPrimaryAction", () => {
  it("uses Get started on the homepage for visitors", () => {
    const action = resolvePublicNavPrimaryAction({
      developerSessionAuthenticated: false,
      pathname: "/",
    });
    expect(action.label).toBe("Get started");
    expect(action.href).toBe("#build-with-abraxas");
  });

  it("uses Continue when a developer session exists off-home", () => {
    const action = resolvePublicNavPrimaryAction({
      developerSessionAuthenticated: true,
      pathname: "/developers/ephemeral-sandbox",
    });
    expect(action.label).toBe("Continue");
    expect(action.href).toBe("/developers/ephemeral-sandbox");
  });

  it("keeps Continue on the homepage without a route hop", () => {
    const action = resolvePublicNavPrimaryAction({
      developerSessionAuthenticated: true,
      pathname: "/",
    });
    expect(action.label).toBe("Continue");
    expect(action.href).toBe("#build-with-abraxas");
  });
});
