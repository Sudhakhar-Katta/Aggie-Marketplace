// One-off end-to-end check of the real sign-up flow (with email verification) against the Firebase emulators:
// sign up, check the rules and API refuse the unverified account, open the emailed link, become a member.
// Prereq: `npm run dev:local` running (the server logs each link instead of emailing it). Uses installed Google Chrome.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const PROJECT = "demo-aggie-furniture-plus";
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
const email = `aggie-${Date.now()}@ucdavis.edu`;
const password = "preview-password-12";

/** Status codes a fresh sign-in gets from the Firestore rules (its own saved items) and from /api/preferences. */
async function access() {
  const signIn = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  const { idToken, localId } = await signIn.json();
  const headers = { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" };
  const rules = await fetch(`http://${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/users/${localId}/saved`, { headers });
  const api = await fetch(`${BASE}/api/preferences`, { method: "POST", headers, body: JSON.stringify({ action: "next" }) });
  return { rules: rules.status, api: api.status };
}

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
try {
  await page.goto(`${BASE}/welcome`);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByText("Step 2 of 6").waitFor();
  await page.getByLabel("First name").fill("Aggie");
  await page.getByLabel("UC Davis email").fill(email);
  await page.locator(".password-field input").fill(password);
  await page.locator(".auth-form button[type=submit]").click();

  await page.getByText("We sent your link.").waitFor({ timeout: 20000 });
  await page.getByText("Step 3 of 6").waitFor();
  assert.ok(await page.getByRole("button", { name: /^Resend in \d+s$/ }).isDisabled());
  console.log("✓ sign-up stopped at the inbox step for", email);

  assert.deepEqual(await access(), { rules: 403, api: 403 });
  console.log("✓ unverified: Firestore rules 403, /api/preferences 403");
  await page.getByRole("button", { name: "I’ve verified" }).click();
  await page.getByText(`${email} isn’t verified yet.`).waitFor();
  console.log("✓ “I’ve verified” refused before the link was opened");
  await page.screenshot({ path: "test-results/step3-emulator.png", fullPage: true });

  const { oobCodes } = await (await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
  const links = oobCodes.filter(code => code.email === email && code.requestType === "VERIFY_EMAIL");
  assert.equal(links.length, 1, "exactly one verification email per sign-up");
  const inbox = await browser.newPage();
  assert.equal((await inbox.goto(links[0].oobLink)).status(), 200);
  await inbox.close();
  console.log("✓ opened the emailed link");

  await page.getByRole("button", { name: "I’ve verified" }).click();
  await page.getByRole("heading", { name: "What brings you here?" }).waitFor({ timeout: 20000 });
  await page.getByText("Step 4 of 6").waitFor();
  assert.deepEqual(await access(), { rules: 200, api: 200 });
  console.log("✓ verified: now a member at step 4; Firestore rules 200, /api/preferences 200 — EMULATOR SIGN-UP OK");
  await page.screenshot({ path: "test-results/step4-emulator.png", fullPage: true });
} finally {
  await browser.close();
}
