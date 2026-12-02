import { expect, test } from "@playwright/test";

// The first HTML of `/` and `/login` is the signed-out page. A signed-in member must never be shown it, not even
// while the app's JavaScript is still loading (see src/lib/first-paint.ts). That needs a real sign-in, so this is
// opt-in. Start `npm run dev:local`, then run:
//   E2E_EMULATORS=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 npx playwright test first-html-member.spec.ts --trace off
test.skip(!process.env.E2E_EMULATORS, "Needs the local emulators (npm run dev:local).");

test("a signed-in member is never shown the landing page, the sign-in form or the \"Sign in\" links while a page loads", async ({ page }) => {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.fallback() : route.abort());
  await page.goto("/welcome?step=2");
  await page.getByLabel("Test account ID").fill(`first-html-${crypto.randomUUID().slice(0, 8)}`);
  await page.getByRole("button", { name: "Sign in as a test student" }).click();
  await page.getByRole("heading", { name: "What should other students call you?" }).waitFor({ timeout: 20_000 });
  await page.getByLabel("First name").fill("Member");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What brings you here?" })).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => localStorage.getItem("aggie-member-hint-v1"))).toBe("1");

  // From here on, every animation frame notes anything on screen that belongs to the signed-out page,
  // and the app's scripts arrive late, so there is a long stretch where only the first HTML is showing.
  await page.addInitScript(() => {
    const shown = new Set<string>();
    (window as unknown as { signedOutShown: Set<string> }).signedOutShown = shown;
    const watch = () => {
      for (const selector of [".landing", ".auth-page", ".signed-out-actions"]) {
        const element = document.querySelector(selector);
        if (element?.checkVisibility({ visibilityProperty: true })) shown.add(selector);
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.route("**/_next/static/**/*.js", async route => { await new Promise(resolve => setTimeout(resolve, 1_000)); await route.fallback(); });

  for (const path of ["/", "/login"]) {
    await page.goto(path);
    // Both pages send a member on, without a new page load, so the notes survive.
    await page.waitForURL(url => url.pathname !== path, { timeout: 30_000 });
    expect(await page.evaluate(() => [...(window as unknown as { signedOutShown: Set<string> }).signedOutShown]), `on ${path}`).toEqual([]);
  }
  await page.goto("/browse");
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => [...(window as unknown as { signedOutShown: Set<string> }).signedOutShown]), "on /browse").toEqual([]);
});
