/**
 * Browser side of UC Davis Google sign-in: Google Identity Services (GIS) and the exchange with /api/auth/google.
 * Google's proof (its ID token) and the custom token are kept only in memory and sent only to our own server
 * and to Firebase. Never log either one.
 */

/** Public OAuth client ID (not a secret). Unset until a live client exists (plan step 3.3). */
export const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";

interface CredentialResponse { credential?: string }
export interface GoogleAccountsId {
  initialize: (config: Record<string, unknown>) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
  disableAutoSelect: () => void;
}
declare global {
  interface Window { google?: { accounts?: { id?: GoogleAccountsId } } }
}

const SCRIPT_SRC = "https://accounts.google.com/gsi/client";
let loading: Promise<GoogleAccountsId> | null = null;

/** Loads Google's script once per page. Rejects if it's blocked (ad blockers, some in-app browsers); calling it again retries. */
export function loadGoogleIdentity(): Promise<GoogleAccountsId> {
  if (typeof window === "undefined") return Promise.reject(new Error("Google sign-in runs in the browser."));
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise<GoogleAccountsId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => { const id = window.google?.accounts?.id; if (id) resolve(id); else { loading = null; script.remove(); reject(new Error("blocked")); } };
    script.onerror = () => { loading = null; script.remove(); reject(new Error("blocked")); };
    document.head.append(script);
  });
  return loading;
}

/**
 * Sets up Google's button: a popup, never automatic sign-in, and a `ucdavis.edu` hint. The hint only helps people
 * pick the right account; the server is what checks it.
 */
export function initializeGoogleButton(id: GoogleAccountsId, onCredential: (credential: string) => void) {
  id.initialize({
    client_id: googleClientId,
    callback: (response: CredentialResponse) => { if (response.credential) onCredential(response.credential); },
    auto_select: false,
    cancel_on_tap_outside: true,
    hd: "ucdavis.edu",
    ux_mode: "popup",
    context: "signin",
  });
}

/** On sign-out: stop Google from signing the last person straight back in on a shared computer. */
export function disableGoogleAutoSelect() {
  try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* Google's script isn't loaded: nothing to turn off */ }
}

/** Friendly message for a failed exchange, by the route's status code. */
export function exchangeErrorMessage(status: number, serverMessage?: string): string {
  if (status === 403) return "That isn’t a UC Davis Google account. Choose your @ucdavis.edu account. You may need to pick “Use another account”.";
  if (status === 401) return "Google couldn't confirm that sign-in. Please try again.";
  if (status === 413 || status === 400) return "Something went wrong with that sign-in. Please try again.";
  return serverMessage || "Sign-in is unavailable right now. Please try again later.";
}

/** Sends Google's proof to our server (in the body, no cookies) and returns the Firebase custom token. */
export async function exchangeGoogleCredential(credential: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/auth/google", {
      method: "POST", cache: "no-store", credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential }),
    });
  } catch { throw new Error("Unable to connect. Check your internet connection and try again."); }
  const body = await response.json().catch(() => ({})) as { token?: unknown; error?: unknown };
  if (!response.ok || typeof body.token !== "string") throw new Error(exchangeErrorMessage(response.status, typeof body.error === "string" ? body.error : undefined));
  return body.token;
}
