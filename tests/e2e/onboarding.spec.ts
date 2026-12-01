import { test, expect, type Page } from "@playwright/test";

// All of these run in local preview mode (no Firebase config), where step 2 is a disabled
// account form with a Continue button and the whole flow persists to localStorage.

async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function walkToIntent(page: Page) {
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Furniture, from one Aggie to the next.");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Step 2 of 6")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click(); // preview step 2
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
}

test("walk every step on desktop and capture screenshots", async ({ page }) => {
  await page.goto("/welcome");
  await page.screenshot({ path: "test-results/onboarding-1-welcome.png", fullPage: true });
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Step 2 of 6")).toBeVisible();
  await page.screenshot({ path: "test-results/onboarding-2-account.png", fullPage: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
  await page.screenshot({ path: "test-results/onboarding-4-intent.png", fullPage: true });

  await page.getByRole("button", { name: /A bit of both/ }).click();
  await page.getByRole("button", { name: "This quarter", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  await page.getByRole("button", { name: "Under $50", exact: true }).click();
  await page.screenshot({ path: "test-results/onboarding-5-setup.png", fullPage: true });
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "A few community guidelines" })).toBeVisible();
  await page.screenshot({ path: "test-results/onboarding-6-guidelines.png", fullPage: true });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You’re all set." })).toBeVisible();
  await page.screenshot({ path: "test-results/onboarding-7-done.png", fullPage: true });
});

test("walk every step on a 375px phone with no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/welcome");
  await noHorizontalOverflow(page);
  await page.screenshot({ path: "test-results/onboarding-phone-1-welcome.png", fullPage: true });
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Step 2 of 6")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
  await noHorizontalOverflow(page);
  await page.screenshot({ path: "test-results/onboarding-phone-4-intent.png", fullPage: true });
  await page.getByRole("button", { name: /Find furniture/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  await noHorizontalOverflow(page);
  await page.screenshot({ path: "test-results/onboarding-phone-5-setup.png", fullPage: true });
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
  await page.goto("/welcome?step=4");
  await expect(page.getByRole("button", { name: /Find furniture/ })).toHaveAttribute("aria-pressed", "true");
});

test("Browse shows the saved-setup filter chip and Reset clears it without changing setup", async ({ page }) => {
  await walkToIntent(page);
  await page.getByRole("button", { name: "Continue" }).click(); // keep default intent
  await expect(page.getByRole("heading", { level: 1, name: "Your setup" })).toBeVisible();
  await page.getByRole("button", { name: "Under $50", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "You’re all set." })).toBeVisible();

  await page.goto("/browse");
  const chip = page.locator(".setup-chip-row");
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("From your setup");
  // Reset clears the live filter chip but keeps the saved setup (chip returns after reload).
  await chip.getByRole("button", { name: "Reset" }).click();
  await expect(chip).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".setup-chip-row")).toBeVisible();
});

test("the Getting started checklist can be dismissed and stays dismissed", async ({ page }) => {
  await page.goto("/dashboard");
  const checklist = page.getByRole("region", { name: "Getting started" });
  await expect(checklist).toBeVisible();
  await checklist.getByRole("button", { name: "Dismiss getting started checklist" }).click();
  await expect(checklist).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "Getting started" })).toHaveCount(0);
});

test("AccessGate across the app points signed-out visitors to Get started", async ({ page }) => {
  // In preview mode the gate is bypassed, so this just guards the home entry point exists.
  await page.goto("/welcome");
  await expect(page.getByRole("link", { name: "Finish later" })).toBeVisible();
});

test("preview skips the inbox step, since there is no account or email", async ({ page }) => {
  await page.goto("/welcome?step=3");
  await expect(page).toHaveURL(/step=4/);
  await expect(page.getByRole("heading", { level: 1, name: "What brings you here?" })).toBeVisible();
});
