import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { BUILD_WITH_ABRAXAS_SECTION_ID } from "./experienceAbraxasCopy";

const ROOT = resolve(__dirname, "../..");

function read(rel: string): string {
  const path = resolve(ROOT, rel);
  expect(existsSync(path), `missing ${rel}`).toBe(true);
  return readFileSync(path, "utf8");
}

describe("welcome route continuity", () => {
  it("redirects /welcome to homepage sandbox chapter", () => {
    const welcome = read("app/welcome/page.tsx");
    expect(welcome).toContain("WelcomeRouteContinuity");
    expect(welcome).not.toContain("ContentCard");
    const continuity = read("components/welcome/WelcomeRouteContinuity.tsx");
    expect(BUILD_WITH_ABRAXAS_SECTION_ID).toBe("build-with-abraxas");
    expect(continuity).toContain('const target = `/#${BUILD_WITH_ABRAXAS_SECTION_ID}`;');
    expect(continuity).toContain("window.location.replace(target)");
  });

  it("embeds focused sandbox entry in unified post-hero region", () => {
    const unified = read("components/home/HomeUnifiedProductEntry.tsx");
    expect(unified).toContain("HomeNativeSandboxChapter");
    const chapter = read("components/home/HomeNativeSandboxChapter.tsx");
    expect(unified).toContain("BUILD_WITH_ABRAXAS_SECTION_ID");
    expect(chapter).not.toContain('id="start-sandbox"');
    expect(chapter).toContain("HomeSandboxSessionEntry");
    expect(chapter).not.toContain("AbraxasHeroCenterpiece");
    expect(chapter).not.toContain("HomeTrustPipelineStrip");
  });

  it("hero keeps product-first CTAs and adds sandbox deep link", () => {
    const hero = read("components/home/premium/PremiumHomeHero.tsx");
    expect(hero).toContain("CINEMATIC_HOME_CTA_PRIMARY_HREF");
    expect(hero).toContain("CINEMATIC_HOME_CTA_PRIMARY");
    expect(hero).toContain("PremiumHomeHeroVisualEnhanced");
  });
});
