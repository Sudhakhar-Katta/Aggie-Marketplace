import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithCustomToken } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { emulatorCustomToken } from "../../src/lib/emulator-sign-in.ts";

// Shared by the messaging specs. Emulators only: every non-local request is blocked in the browser, and the
// direct (no-UI) clients below connect to the local emulators for the demo- project, never a real one.

export const shots = (name: string) => `test-results/messaging/${name}.png`;
export const uniqueId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

export type Student = { context: BrowserContext; page: Page; uid: string; name: string };

/** A new student in their own browser: emulator test sign-in, then the first-name step. */
export async function signIn(browser: Browser, name: string): Promise<Student> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await blockOutsideRequests(page);
  const uid = uniqueId(name.toLowerCase());
  await page.goto("/welcome?step=2");
  await page.getByLabel("Test account ID").fill(uid);
  await page.getByRole("button", { name: "Sign in as a test student" }).click();
  await page.getByRole("heading", { name: "What should other students call you?" }).waitFor({ timeout: 30_000 });
  await page.getByLabel("First name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What brings you here?" })).toBeVisible({ timeout: 30_000 });
  return { context, page, uid, name };
}

export async function blockOutsideRequests(page: Page) {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.fallback() : route.abort());
}

/** The seller publishes a real listing through /sell. Returns its URL and ID. */
export async function publishListing(seller: Student, title = `Oak study desk ${Date.now().toString(36)}`) {
  const { page } = seller;
  await page.goto("/sell");
  await page.getByLabel(/^Photos/).setInputFiles("public/images/desk.png");
  await page.getByLabel("Listing title").fill(title);
  await page.getByLabel(/^Price/).fill("35");
  await page.getByLabel("Category").selectOption("Desks & tables");
  await page.getByLabel(/^Condition/).selectOption("Good");
  await page.getByLabel(/^Dimensions/).fill("40 x 20 x 30 in");
  await page.getByLabel("Tell us about it").fill("A sturdy desk used for the two-student messaging test.");
  await page.locator(".form-actions button[type=submit]").click();
  await expect(page).toHaveURL(/\/listings\/[^/?]+$/, { timeout: 60_000 });
  const url = page.url();
  return { url, id: url.split("/listings/")[1], title };
}

/** The buyer opens the listing, taps "Message <seller>" and lands in the chat. Returns the chat URL. */
export async function openChat(buyer: Student, listingUrl: string, sellerName: string) {
  await buyer.page.goto(listingUrl);
  await buyer.page.getByRole("button", { name: `Message ${sellerName}` }).click();
  await expect(buyer.page).toHaveURL(/\/inbox\?conversation=/, { timeout: 30_000 });
  await expect(box(buyer.page)).toBeVisible({ timeout: 30_000 });
  return buyer.page.url();
}

export const log = (page: Page) => page.getByRole("log", { name: "Conversation messages" });
export const box = (page: Page) => page.getByLabel("Message", { exact: true });
export const sendButton = (page: Page) => page.getByRole("button", { name: "Send", exact: true });
export const bubbles = (page: Page) => log(page).locator(".message p");
export const notice = (page: Page, text: RegExp | string) => page.getByText(text).first();

export const sendingButton = (page: Page) => page.getByRole("button", { name: "Sending…", exact: true });
/** Types and sends one message, and waits until it's saved (the box is clear and Send is back). */
export async function send(page: Page, text: string, submit: "click" | "enter" = "click") {
  await box(page).fill(text);
  if (submit === "enter") await box(page).press("Enter"); else await sendButton(page).click();
  await expect(box(page)).toHaveValue("", { timeout: 30_000 });
  await expect(sendingButton(page)).toHaveCount(0, { timeout: 30_000 });
}

export async function closeAll(...students: Student[]) {
  for (const student of students) await student.context.close();
}

// ---- Direct clients: the same Firebase web SDK the app uses, talking to the emulators without the UI. ----
// They act exactly like a student who skips the app and writes to Firestore themselves, so the rules decide.

const PROJECT = "demo-aggie-furniture-plus";
export type DirectClient = { uid: string; db: Firestore; app: FirebaseApp; close: () => Promise<void> };

export async function directClient(uid: string): Promise<DirectClient> {
  const app = initializeApp({ apiKey: "demo-api-key", projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com`, appId: "1:000000000000:web:0000000000000000000000" }, `direct-${uid}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  await signInWithCustomToken(auth, emulatorCustomToken(uid));
  return { uid, db, app, close: () => deleteApp(app) };
}

/** Resolves to "allowed" or the Firestore error code, so a test can say what the rules did. */
export async function outcome(write: Promise<unknown>): Promise<string> {
  try { await write; return "allowed"; } catch (error) { return (error as { code?: string }).code ?? String(error); }
}
