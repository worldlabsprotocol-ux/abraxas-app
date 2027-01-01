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
    expect(entry).toContain("useSandboxExecutionReady");
    expect(entry).toContain("sandboxExecutionBlocked");
    expect(entry).toMatch(/needs_account.*!sandboxExecutionBlocked/s);
    expect(entry).not.toMatch(/if \(showOptionalDiscovery\) \{\s*return/);
    expect(entry).toContain("activateHomepageStartBuilding");
  });

  it("allows persistent sign-in while sandbox provisioning is gated", () => {
    const entry = read("components/home/HomeSandboxSessionEntry.tsx");
    expect(entry).toMatch(/authMode === "ephemeral_wallet" \|\| sandboxExecutionBlocked[\s\S]*?<NativeAccountSolanaPanel persistentAccount/);
    expect(entry).toContain("if (enrolling.current || sandboxExecutionBlocked || sessionChecking) return;");
  });

  it("uses trader quick-start copy", () => {
    const copy = read("lib/home/homepageBuilderEntryCopy.ts");
    expect(copy).toContain("Connect wallet");
    expect(copy).toContain("Start sandbox");
  });

  it("wires header Start building to homepage activation", () => {
    const nav = read("components/nav/PublicNavPrimaryActionLink.tsx");
    expect(nav).toContain("activateHomepageStartBuilding");
  });
});