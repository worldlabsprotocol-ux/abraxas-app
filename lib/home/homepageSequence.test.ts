import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");

function read(rel: string): string {
  const path = resolve(ROOT, rel);
  expect(existsSync(path), `missing ${rel}`).toBe(true);
  return readFileSync(path, "utf8");
}

describe("homepage journey sequence", () => {
  it("places the sandbox entry directly after the hero and before the protocol signal", () => {
    const shell = read("components/redesign/RedesignHome.tsx");
    const body = shell.slice(shell.indexOf("function HomeContent"));
    const heroIdx = body.indexOf("{hero}");
    const unifiedIdx = body.indexOf("<HomeUnifiedProductEntry");
    const marqueeIdx = body.indexOf("<HomeProtocolSignalMarquee");
    expect(heroIdx).toBeGreaterThan(-1);
    expect(unifiedIdx).toBeGreaterThan(heroIdx);
    expect(marqueeIdx).toBeGreaterThan(unifiedIdx);
  });

  it("links the existing discovery section to the unified Solana token check", () => {
    const shell = read("components/redesign/RedesignHome.tsx");
    const discovery = shell.match(/<section aria-labelledby="trade-edge-discovery"[\s\S]*?<\/section>/)?.[0];
    expect(discovery).toContain(">Abraxas Token Check</h2>");
    expect(discovery).toContain("Check a Solana token. Explore verified evidence. See what changed.");
    expect(discovery).toContain('href="/token-trust-check">Check a Token');
    expect(shell.indexOf(discovery!)).toBeLessThan(shell.indexOf("<HomeUnifiedProductEntry"));
  });

  it("unified entry leads with sandbox workspace only", () => {
    const unified = read("components/home/HomeUnifiedProductEntry.tsx");
    expect(unified).toContain("HomeNativeSandboxChapter");
    expect(unified).not.toContain("HomeHowAbraxasWorksSection");
    expect(unified).not.toContain("abx-home-unified-entry__nav");
  });
});
