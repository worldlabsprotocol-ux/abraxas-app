// FILE: lib/home/homepageBuilderFirstUse.test.ts

import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");

function read(rel: string): string {
  const path = resolve(ROOT, rel);
  expect(existsSync(path), `missing ${rel}`).toBe(true);
  return readFileSync(path, "utf8");
}

describe("homepage builder first-use entry", () => {
  it("does not gate the workspace behind collapsed-only discovery", () => {
    const entry = read("components/home/HomeSandboxSessionEntry.tsx");
    expect(entry).toContain("HomeBuilderEntryIntro");
    expect(entry).not.toMatch(/if \(showOptionalDiscovery\) \{\s*return/);
    expect(entry).toContain("activateHomepageStartBuilding");
  });

  it("wires header Start building to homepage activation", () => {
    const nav = read("components/nav/PublicNavPrimaryActionLink.tsx");
    expect(nav).toContain("activateHomepageStartBuilding");
  });
});