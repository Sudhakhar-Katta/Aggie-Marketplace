import { test, expect, type Page } from "@playwright/test";

// Preview mode: the full journey is walkable and the landing shows until onboarding is completed.

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function completeOnboarding(page: Page) {
  await page.goto("/welcome");
  await page.getByRole("link", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Step 2 of 5")).toBeVisible();
  await page.getByRole("button", { name: "Continue in preview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You’re all set." })).toBeVisible();
}

test("landing renders with working CTAs on desktop", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Your next place, furnished by Aggies." })).toBeVisible();
  const hero = page.locator(".landing-hero-copy");
  await expect(hero.getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/welcome");
  await expect(hero.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  await expect(page.getByRole("link", { name: "Skip to the preview" })).toBeVisible();
  await page.screenshot({ path: "test-results/landing-desktop.png", fullPage: true });
});

test("landing fits a 375px phone with no overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Your next place, furnished by Aggies." })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: "test-results/landing-phone.png", fullPage: true });
});

test("full journey: landing → Get started → onboarding → dashboard", async ({ page }) => {
  await page.goto("/");
  await page.locator(".landing-hero-copy").getByRole("link", { name: "Get started" }).click();
  await expect(page).toHaveURL(/\/welcome/);
  await completeOnboarding(page);
  // A finished preview visitor who returns to / lands on the dashboard.
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { level: 1, name: /^Hi,/ })).toBeVisible();
});

test("/?q=desk forwards to /browse?q=desk with the search applied", async ({ page }) => {
  await page.goto("/?q=desk");
  await expect(page).toHaveURL(/\/browse\?q=desk/);
  await expect(page.getByRole("searchbox", { name: "Search furniture" })).toHaveValue("desk");
});

test("dashboard shows friendly empty states, then real saved data", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1, name: /^Hi,/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No messages yet" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "You haven't listed anything yet" })).toBeVisible();
  await page.screenshot({ path: "test-results/dashboard-empty.png", fullPage: true });

  // Save a find on Browse, then it appears on the dashboard's Saved card.
  await page.goto("/browse");
  await page.getByRole("button", { name: "Save Compact linen loveseat", exact: true }).click();
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Saved" }).getByText("1")).toBeVisible();
  await expect(page.locator(".dashboard-saved").getByRole("heading", { name: "Compact linen loveseat" })).toBeVisible();
  await page.screenshot({ path: "test-results/dashboard-data.png", fullPage: true });
});

test("phone tab bar shows Home, Browse, Sell, Saved, Inbox", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/browse");
  const tabs = page.getByRole("navigation", { name: "Mobile navigation" });
  for (const label of ["Home", "Browse", "Sell", "Saved", "Inbox"]) {
    await expect(tabs.getByRole("link", { name: label })).toBeVisible();
  }
  await noOverflow(page);
});

test("the landing's sample comparison answers a pick and saves nothing", async ({ page }) => {
  await page.goto("/");
  const section = page.locator(".landing-discover");
  await expect(section.getByRole("heading", { level: 2, name: "Which would you rather have?" })).toBeVisible();
  // Discover's preference state and saved pieces must not change.
  const learned = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([key]) => key.startsWith("aggie-preferences") || key === "aggie-preview-v1").map(([key, value]) => [key, key === "aggie-preview-v1" ? JSON.parse(value).saved : value]).sort()));
  await page.waitForFunction(() => localStorage.getItem("aggie-preview-v1") !== null);
  const before = await learned();
  await section.getByRole("button", { name: "Choose this" }).first().click();
  await expect(section.getByRole("button", { name: "Chosen" })).toHaveAttribute("aria-pressed", "true");
  await expect(section.locator(".landing-try-result")).toContainText("You picked the everyday reading chair.");
  await expect(section.getByRole("link", { name: "Try Discover" })).toHaveAttribute("href", "/discover");
  expect(await learned()).toBe(before);
});
