import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

for (const width of [390, 1440]) {
  test(`public customer entry at ${width}px`, async ({ page, baseURL }) => {
    if (!baseURL) throw new Error("A verified Preview origin is required");
    const origin = new URL(baseURL).origin;
    await page.route("**/*", (route) => {
      const request = route.request();
      return new URL(request.url()).origin === origin && ["GET", "HEAD"].includes(request.method())
        ? route.continue()
        : route.abort();
    });
    await page.setViewportSize({ width, height: 900 });

    const openHome = async () => {
      const response = await page.goto("/");
      const finalUrl = new URL(page.url());
      const sameOrigin = finalUrl.origin === origin;
      const target = sameOrigin ? finalUrl.origin + finalUrl.pathname : "[off-origin]";
      expect(sameOrigin && response?.ok(), `Homepage navigation to ${target} returned HTTP ${response?.status() ?? "none"}`).toBe(true);
    };
    await openHome();
    const hero = page.locator(".abx-home-hero");
    const title = hero.getByRole("heading", { level: 1 });
    await expect(title).toHaveText("Every important action deserves proof.");
    const globe = hero.getByRole("img");
    await expect(globe).toBeVisible();
    await expect.poll(() => globe.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    expect((await globe.boundingBox())?.width).toBeGreaterThanOrEqual(140);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const typography = await title.evaluate((el) => ({
      family: getComputedStyle(el).fontFamily,
      display: getComputedStyle(el).getPropertyValue("--font-display").trim(),
      loaded: [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family),
    }));
    const displayFamily = typography.display.split(",")[0]?.trim().replace(/["']/g, "");
    expect(displayFamily).toBeTruthy();
    expect(typography.family).toContain(displayFamily);
    expect(typography.loaded.some((family) => family.replace(/["']/g, "") === displayFamily)).toBe(true);
    const simplified = process.env.PR1058_EXPECTED_SHA === "c4dc0ed6d521626f2db6f70ec79d33096b08d0ed";
    if (simplified) {
      await expect(page.getByRole("link", { name: "Get started", exact: true })).toHaveCount(1);
      await expect(page.getByRole("heading", { name: "What is Abraxas?", exact: true })).toHaveCount(1);
      await expect(page.locator(".abx-home-proof-example details")).not.toHaveAttribute("open");
    }
    const columns = page.locator(".abx-home-product-grid").first();
    await expect(columns.locator("li")).toHaveCount(3);
    const trackCount = await columns.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(" ").length);
    expect(trackCount).toBe(width === 390 ? 1 : 3);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(hero.getByRole("link", { name: "Sign in" })).toHaveCSS("color", "rgb(232, 202, 134)");

    if (width === 390) {
      const menu = page.getByRole("button", { name: "Open navigation menu" });
      await expect(menu).toBeVisible();
      await menu.click();
      await expect(page.getByRole("link", { name: "Passport", exact: true })).toBeVisible();
      await openHome();
    } else {
      await expect(page.getByLabel("Site sections")).toBeVisible();
      await expect(page.getByLabel("Site sections").getByRole("button", { name: "Product" })).toBeVisible();
    }

    await hero.getByRole("link", { name: "Get started" }).click();
    await expect(page).toHaveURL(/#build-with-abraxas$/);
    await expect(page.locator("#build-with-abraxas")).toBeInViewport();

    for (const [name, path] of [
      ["Sign in", "/account"],
      [simplified ? "Explore organization access" : "Manage team access", "/account/organizations"],
      ["Open Passport", "/passport"],
      ["Check a token", "/token-trust-check"],
      [simplified ? "Verify a proof" : "Verify independently", "/verify"],
    ]) {
      await openHome();
      const link = page.locator(".abx-home-hero, .abx-home-section").getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", path);
      await link.click();
      await expect(page).toHaveURL(new URL(path, origin).href);
      const destination = await page.reload();
      expect(destination?.ok()).toBe(true);
    }
  });
}
