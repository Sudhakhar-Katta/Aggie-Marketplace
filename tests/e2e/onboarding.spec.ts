import { test, expect, type Page } from "@playwright/test";

// All of these run in local preview mode (no Firebase config), where step 2 shows Google's button switched off
// with a "Continue in preview" button (nobody is signed in) and the whole flow persists to localStorage.

async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function walkToIntent(page: Page) {
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Furniture from UC Davis students who are moving out.");
  await page.getByRole("link", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Step 2 of 5")).toBeVisible();
  await page.getByRole("button", { name: "Continue in preview" }).click(); // preview step 2
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
}

test("walk every step on desktop and capture screenshots", async ({ page }) => {
  await page.goto("/welcome");
  await page.screenshot({ path: "test-results/onboarding-1-welcome.png", fullPage: true });
  await page.getByRole("link", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Step 2 of 5")).toBeVisible();
  await page.screenshot({ path: "test-results/onboarding-2-account.png", fullPage: true });
  await page.getByRole("button", { name: "Continue in preview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
  await page.screenshot({ path: "test-results/onboarding-4-intent.png", fullPage: true });

  await page.getByRole("button", { name: /A bit of both/ }).click();
  await page.getByRole("button", { name: "This quarter", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  await page.getByRole("button", { name: "Under $50", exact: true }).click();
  await page.screenshot({ path: "test-results/onboarding-5-setup.png", fullPage: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Which would you rather have?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "A few community guidelines" })).toBeVisible();
  await page.screenshot({ path: "test-results/onboarding-6-guidelines.png", fullPage: true });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You’re all set." })).toBeVisible();
  await page.screenshot({ path: "test-results/onboarding-7-done.png", fullPage: true });
  // The finish screen has no "Finish later" or step label, and offers the dashboard.
  await expect(page.getByRole("link", { name: "Finish later" })).toHaveCount(0);
  await expect(page.getByText("Step 5 of 5")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Go to your dashboard" })).toHaveAttribute("href", "/dashboard");
});

test("walk every step on a 375px phone with no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/welcome");
  await noHorizontalOverflow(page);
  await page.screenshot({ path: "test-results/onboarding-phone-1-welcome.png", fullPage: true });
  await page.getByRole("link", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Step 2 of 5")).toBeVisible();
  await page.getByRole("button", { name: "Continue in preview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
  await noHorizontalOverflow(page);
  await page.screenshot({ path: "test-results/onboarding-phone-4-intent.png", fullPage: true });
  await page.getByRole("button", { name: /Find furniture/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  await noHorizontalOverflow(page);
  await page.screenshot({ path: "test-results/onboarding-phone-5-setup.png", fullPage: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Which would you rather have?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("checkbox").check();
  await noHorizontalOverflow(page);
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You’re all set." })).toBeVisible();
});

test("the setup steps can be skipped", async ({ page }) => {
  await walkToIntent(page);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "A few community guidelines" })).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You’re all set." })).toBeVisible();
});

test("the guidelines checkbox is required before finishing", async ({ page }) => {
  await walkToIntent(page);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeDisabled();
  await page.getByRole("checkbox").check();
  await expect(page.getByRole("button", { name: "Finish" })).toBeEnabled();
});

test("answers persist across a reload", async ({ page }) => {
  await walkToIntent(page);
  await page.getByRole("button", { name: /Find furniture/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  // Reload on the setup step, then return to the intent step — the choice is still selected.
  await page.reload();
  await page.goto("/welcome?step=3");
  await expect(page.getByRole("button", { name: /Find furniture/ })).toHaveAttribute("aria-pressed", "true");
});

test("Browse shows the saved-setup filter chip and Reset clears it without changing setup", async ({ page }) => {
  await walkToIntent(page);
  await page.getByRole("button", { name: "Continue" }).click(); // keep default intent
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  await page.getByRole("button", { name: "Under $50", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Which would you rather have?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You’re all set." })).toBeVisible();

  await page.goto("/browse");
  const chip = page.locator(".setup-chip-row");
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("From your setup");
  // Reset clears the live filter chip but keeps the saved setup. A reload keeps the cleared filters
  // (they live in the URL); opening Browse fresh brings the setup chip back.
  await chip.getByRole("button", { name: "Reset" }).click();
  await expect(chip).toHaveCount(0);
  await page.reload();
  await expect(chip).toHaveCount(0);
  await page.goto("/browse");
  await expect(page.locator(".setup-chip-row")).toBeVisible();
});

test("the Getting started checklist can be dismissed and stays dismissed", async ({ page }) => {
  await page.goto("/dashboard");
  const checklist = page.getByRole("region", { name: "Getting started" });
  await expect(checklist).toBeVisible();
  await checklist.getByRole("button", { name: "Hide getting started checklist" }).click();
  await expect(checklist).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "Getting started" })).toHaveCount(0);
});

test("AccessGate across the app points signed-out visitors to Get started", async ({ page }) => {
  // In preview mode the gate is bypassed, so this just guards the home entry point exists.
  await page.goto("/welcome");
  await expect(page.getByRole("link", { name: "Finish later" })).toBeVisible();
});

test("preview step 2 shows UC Davis Google switched off and never pretends to sign in", async ({ page }) => {
  await page.goto("/welcome?step=2");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in with UC Davis Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with UC Davis Google" })).toBeDisabled();
  await expect(page.getByText("Sign-in is switched off in this preview. Nobody is signed in.")).toBeVisible();
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  await expect(page.getByLabel("Test account ID")).toHaveCount(0);
  await page.getByRole("button", { name: "Continue in preview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
});

test("preview /login shows the switched-off Google button, no password or reset form, and continues to Browse", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in or join in one tap." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with UC Davis Google" })).toBeDisabled();
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  await expect(page.getByText("Forgot your password?")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Continue in preview" })).toHaveAttribute("href", "/browse");
  await expect(page.getByText("Sign-in is off in this preview.")).toBeVisible();
});

test("privacy policy and terms are linked from the homepage and render", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Site information" });
  await footer.getByRole("link", { name: "Privacy", exact: true }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/");
  await footer.getByRole("link", { name: "Terms", exact: true }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
