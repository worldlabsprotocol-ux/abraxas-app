// FILE: lib/home/homepageStartBuilding.test.ts
/** @vitest-environment jsdom */

import { afterEach, describe, expect, it } from "vitest";
import {
  HOME_BUILDER_DISCOVERY_STORAGE_KEY,
  readHomeBuilderDiscoveryIntent,
} from "@/lib/home/homeBuilderDiscovery";
import { primeHomepageBuilderEntryIfNeeded } from "@/lib/home/homepageStartBuilding";

describe("homepageStartBuilding", () => {
  afterEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("seeds exploring + wallet_control when discovery is empty", () => {
    expect(primeHomepageBuilderEntryIfNeeded()).toBe(true);
    const intent = readHomeBuilderDiscoveryIntent();
    expect(intent?.platform).toBe("exploring");
    expect(intent?.policyPackId).toBe("wallet_control");
  });

  it("does not overwrite an existing discovery intent", () => {
    window.sessionStorage.setItem(
      HOME_BUILDER_DISCOVERY_STORAGE_KEY,
      JSON.stringify({
        platform: "api",
        policyPackId: "age_18_retail",
        updatedAt: new Date().toISOString(),
      }),
    );
    expect(primeHomepageBuilderEntryIfNeeded()).toBe(false);
    expect(readHomeBuilderDiscoveryIntent()?.platform).toBe("api");
  });
});