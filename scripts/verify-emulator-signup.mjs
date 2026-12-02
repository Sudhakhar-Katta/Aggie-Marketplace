// One-off end-to-end check of the real sign-up flow against the Firebase emulators, using the emulator-only test
// sign-in (the page makes its own unsigned custom token with ucdavis: true; the server needs no shortcut).
// Then the name step, then step 3, and checks the Firestore rules let the new session save its setup.
// Prereqs: `npm run dev:local` running (Auth+Firestore+Storage emulators and next dev on :3000 with
// NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true), or set PLAYWRIGHT_BASE_URL to another dev server started the same way.
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const uid = `verify-${Date.now()}`;
mkdirSync("test-results", { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
try {
  await page.goto(`${BASE}/welcome`);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByText("Step 2 of 5").waitFor();
  await page.getByRole("heading", { name: "Sign in with UC Davis Google" }).waitFor();
  await page.screenshot({ path: "test-results/step2-emulator.png", fullPage: true });

  // Emulator test sign-in (never in production builds).
  await page.getByLabel("Test account ID").fill(uid);
  await page.getByRole("button", { name: "Sign in as a test student" }).click();

  // A new account has no name: step 2 asks for one before anything is posted.
  await page.getByRole("heading", { name: "What should other students call you?" }).waitFor({ timeout: 20000 });
  await page.screenshot({ path: "test-results/step2-name-emulator.png", fullPage: true });
  await page.getByLabel("First name").fill("Aggie");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByRole("heading", { name: "What brings you here?" }).waitFor({ timeout: 20000 });
  await page.getByText("Step 3 of 5").waitFor();
  // Saving the answer writes users/<uid> through the rules, which only accept our marked sign-in.
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("heading", { name: "Your setup" }).waitFor({ timeout: 20000 });
  await page.screenshot({ path: "test-results/step4-emulator.png", fullPage: true });

  await page.goto(`${BASE}/profile`);
  await page.getByText("Signed in with UC Davis Google").waitFor({ timeout: 20000 });
  await page.getByText(uid).waitFor();
  await page.getByRole("heading", { name: "Welcome, Aggie." }).waitFor();
  console.log("✓ test sign-in → name → step 3 → setup saved → /profile shows the account ID — EMULATOR SIGN-UP OK");
} finally {
  await browser.close();
}
