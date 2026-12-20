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
  it("places verification-first entry after the hero and before the protocol signal", () => {
    const shell = read("components/redesign/RedesignHome.tsx");
    const body = shell.slice(shell.indexOf("function HomeContent"));
    const heroIdx = body.indexOf("{hero}");
    const experienceIdx = body.indexOf("<HomeExperienceAbraxas");
    const unifiedIdx = body.indexOf("<HomeUnifiedProductEntry");
    const marqueeIdx = body.indexOf("<HomeProtocolSignalMarquee");
    expect(heroIdx).toBeGreaterThan(-1);
    expect(experienceIdx).toBeGreaterThan(heroIdx);
    expect(unifiedIdx).toBeGreaterThan(experienceIdx);
    expect(marqueeIdx).toBeGreaterThan(unifiedIdx);
  });

  it("links Token Check from Experience Abraxas instead of inline panel", () => {
    const copy = read("lib/home/experienceAbraxasCopy.ts");
    expect(copy).toContain('href: "/token-trust-check"');
    const shell = read("components/redesign/RedesignHome.tsx");
    expect(shell).not.toContain("PublicTokenCheckPanel");
    expect(shell).toContain('href="/passport"');
  });

  it("unified entry leads with sandbox workspace only", () => {
    const unified = read("components/home/HomeUnifiedProductEntry.tsx");
    expect(unified).toContain("HomeNativeSandboxChapter");
    expect(unified).not.toContain("HomeHowAbraxasWorksSection");
    expect(unified).not.toContain("abx-home-unified-entry__nav");
  });
});
