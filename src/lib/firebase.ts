import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
export const firebaseConfigured = Object.values(config).every(Boolean);
// Public key for the bot check on verification emails (README "Bot check"). Without it, or with the emulators, there's no check.
const recaptchaSiteKey = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" ? undefined : process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
export const botCheckEnabled = Boolean(recaptchaSiteKey);
let services: ReturnType<typeof initializeServices> | undefined;
function initializeServices() {
  const app = getApps().length ? getApp() : initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const storage = getStorage(app);
  if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" && typeof window !== "undefined") {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    connectStorageEmulator(storage, "127.0.0.1", 9199);
  }
  return { auth, db, storage };
}
export function getFirebase() {
  if (!firebaseConfigured) throw new Error("Firebase is not configured. This is a local preview.");
  services ??= initializeServices();
  return services;
}

/**
 * A single-use App Check token for one verification email, or null if there isn't one (the server decides what to do).
 * App Check must stay on its own Firebase app. Auth waits for App Check on its own app, so on the main one a blocked
 * reCAPTCHA script would stall sign-in. The SDK never gives up on a blocked script, hence the timeout.
 */
export async function getAppCheckToken(): Promise<string | null> {
  if (!recaptchaSiteKey) return null;
  getFirebase(); // The main app must exist first: initializeServices() calls getApp() if there's any app at all.
  const token = (async () => {
    const { getLimitedUseToken, initializeAppCheck, ReCaptchaEnterpriseProvider } = await import("firebase/app-check");
    const app = getApps().find(a => a.name === "app-check") ?? initializeApp(config, "app-check");
    // With the same key, calling this again returns the same instance.
    const appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey), isTokenAutoRefreshEnabled: false });
    return (await getLimitedUseToken(appCheck)).token;
  })().catch(() => null);
  return Promise.race([token, new Promise<null>(resolve => setTimeout(resolve, 10_000, null))]);
}
