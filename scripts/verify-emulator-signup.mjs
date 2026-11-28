// One-off end-to-end check of the real sign-up flow (no email verification) against the Firebase emulators.
// Prereqs: Auth+Firestore+Storage emulators running, and a dev server on :3000 started with
// NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true (+ the five NEXT_PUBLIC_FIREBASE_* demo values) and
// FIREBASE_AUTH_EMULATOR_HOST/FIRESTORE_EMULATOR_HOST set for the server route.
import { chromium } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const PROJECT = "demo-aggie-furniture-plus";
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const email = `aggie-${Date.now()}@ucdavis.edu`;
const password = "preview-password-12";

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
try {
  await page.goto(`${BASE}/welcome`);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByText("Step 2 of 5").waitFor();
  await page.screenshot({ path: "test-results/step2-emulator.png", fullPage: true });

  await page.getByLabel("First name").fill("Aggie");
  await page.getByLabel("UC Davis email").fill(email);
  await page.locator(".password-field input").fill(password);
  await page.locator(".auth-form button[type=submit]").click();

  // Verification is off by product decision: sign-up goes straight to "What brings you here?" (step 3 of 5).
  await page.getByRole("heading", { name: "What brings you here?" }).waitFor({ timeout: 20000 });
  await page.getByText("Step 3 of 5").waitFor();
  console.log("✓ signup advanced straight to setup for", email, "— EMULATOR SIGN-UP OK");
  await page.screenshot({ path: "test-results/step3-emulator.png", fullPage: true });
} finally {
  await browser.close();
}
