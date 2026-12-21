// "Email me when it opens" on the countdown page. Pure, so it runs in the browser, the server and `node --test`.
// Only exact @ucdavis.edu addresses are accepted. Nothing here is used for sign-in or to match accounts.

export const MAX_EMAIL_LENGTH = 254;
/** Requests from one network per hour before the server says "try again later". */
export const MAX_SIGNUPS_PER_WINDOW = 20;
export const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
/** Where the preview (no Firebase) keeps the address, so the form can show it's saved. */
export const PREVIEW_SIGNUP_KEY = "aggie-launch-signup-v1";

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

/** An exact `name@ucdavis.edu` address: no subdomains, no spaces, a plain local part. */
export function isUcDavisEmail(email: string): boolean {
  if (email.length === 0 || email.length > MAX_EMAIL_LENGTH) return false;
  return /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@ucdavis\.edu$/.test(email) && !email.includes("..");
}

export type SignupResult = "saved" | "invalid" | "limited" | "unavailable";

export const signupMessages: Record<SignupResult, string> = {
  saved: "You're on the list. We'll email you when it opens.",
  invalid: "Use your UC Davis email, like aggie@ucdavis.edu.",
  limited: "Too many tries from this network. Try again in an hour.",
  unavailable: "That didn't save. Try again in a minute.",
};

export function nextWindow(previous: { count: number; windowStart: number } | null, now: number): { count: number; windowStart: number } {
  if (!previous || now - previous.windowStart >= SIGNUP_WINDOW_MS) return { count: 1, windowStart: now };
  return { count: previous.count + 1, windowStart: previous.windowStart };
}

export function overLimit(window: { count: number; windowStart: number }, now: number): boolean {
  return now - window.windowStart < SIGNUP_WINDOW_MS && window.count > MAX_SIGNUPS_PER_WINDOW;
}
