// FILE: lib/home/homepageStartBuilding.test.ts
/** @vitest-environment jsdom */

import { afterEach, describe, expect, it } from "vitest";
import { readHomeBuilderDiscoveryIntent, writeHomeBuilderDiscoveryIntent } from "@/lib/home/homeBuilderDiscovery";
import { primeHomepageBuilderEntryIfNeeded } from "@/lib/home/homepageStartBuilding";

describe("homepageStartBuilding", () => {
  afterEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("does not auto-seed a policy pack when discovery is empty", () => {
    expect(primeHomepageBuilderEntryIfNeeded()).toBe(false);
    expect(readHomeBuilderDiscoveryIntent()).toBeNull();
  });

  it("does not overwrite an existing discovery intent", () => {
    writeHomeBuilderDiscoveryIntent({
      platform: "api",
      policyPackId: "age_18_retail",
    });
    expect(primeHomepageBuilderEntryIfNeeded()).toBe(false);
    expect(readHomeBuilderDiscoveryIntent()?.platform).toBe("api");
  });
});