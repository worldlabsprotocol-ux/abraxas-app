// FILE: lib/home/experienceAbraxasHome.test.ts

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUILD_WITH_ABRAXAS_SECTION_ID,
  EXPERIENCE_ABRAXAS_HEADLINE,
  EXPERIENCE_ABRAXAS_SECTION_ID,
} from "./experienceAbraxasCopy";

describe("experience-first homepage", () => {
  it("places the optional proof example after workspace setup", () => {
    const shell = readFileSync(resolve("components/redesign/RedesignHome.tsx"), "utf8");
    const body = shell.slice(shell.indexOf("function HomeContent"));
    const builderIdx = body.indexOf("<HomeUnifiedProductEntry");
    expect(body.indexOf("{hero}")).toBeGreaterThan(-1);
    expect(builderIdx).toBeGreaterThan(body.indexOf("{hero}"));
    expect(body.indexOf("<HomeExperienceAbraxas")).toBeGreaterThan(builderIdx);
    expect(shell).not.toContain("PublicTokenCheckPanel");
  });

  it("uses verification-first section ids and copy", () => {
    const copy = readFileSync(resolve("lib/home/experienceAbraxasCopy.ts"), "utf8");
    expect(EXPERIENCE_ABRAXAS_SECTION_ID).toBe("experience-abraxas");
    expect(BUILD_WITH_ABRAXAS_SECTION_ID).toBe("build-with-abraxas");
    expect(EXPERIENCE_ABRAXAS_HEADLINE).toMatch(/Don't just trust it/i);
    expect(copy).toContain("Practice example only");
  });

  it("keeps the portable verifier inside an optional practice example", () => {
    const experience = readFileSync(resolve("components/home/HomeExperienceAbraxas.tsx"), "utf8");
    expect(experience).toMatch(/<details[^>]*>[\s\S]*<PortableIndependentVerifyPanel[\s\S]*<\/details>/);
  });
});