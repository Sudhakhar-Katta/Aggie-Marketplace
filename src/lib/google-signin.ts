/**
 * Pure pieces of POST /api/auth/google (no Firebase, no network), shared by the route and its tests.
 * The route itself is built by createGoogleSignInHandler in google-signin-server.ts.
 */

/** The only Google Workspace domain allowed to sign in. */
export const UC_DAVIS_DOMAIN = "ucdavis.edu";
/** Issuers Google uses for ID tokens. Passed explicitly: the library's default list also accepts its universe domain. */
export const GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"];
/** Request bodies larger than this are refused without reading the rest. A Google ID token is about 1–2 KB. */
export const MAX_BODY_BYTES = 8 * 1024;
/** Longest Google ID token accepted in the body. */
export const MAX_CREDENTIAL_LENGTH = 4096;
/** Collection holding `{ uid, email, createdAt }` per Google account ID. Server-only: the rules list no match for it. */
export const GOOGLE_ACCOUNTS = "googleAccounts";

/** Exactly `something@ucdavis.edu`: lowercase domain, no spaces, no subdomain or look-alike. */
const UC_DAVIS_EMAIL = /^[^\s@]+@ucdavis\.edu$/;
/** Google account IDs (`sub`) are numeric strings; allow a little more, but never `/` or anything a document ID can't hold. */
const GOOGLE_SUB = /^[A-Za-z0-9_-]{1,255}$/;
/** Account IDs this route creates (28 URL-safe characters) or that a person could have put in a lookup record. */
const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,128}$/;

export type ClaimsResult =
  | { ok: true; sub: string; email: string }
  | { ok: false; reason: "email-not-verified" | "wrong-domain" | "wrong-email" | "bad-subject" };

/**
 * Check 3 of the route (after the signature, issuer, expiry and audience were verified):
 * `email_verified` must be the boolean `true`, `hd` exactly `ucdavis.edu`, and the email exactly `x@ucdavis.edu`.
 * Google says `hd` is what limits sign-in to one organization; the email's domain alone isn't enough.
 */
export function checkGoogleClaims(payload: unknown): ClaimsResult {
  const claims = (typeof payload === "object" && payload !== null ? payload : {}) as Record<string, unknown>;
  if (claims.email_verified !== true) return { ok: false, reason: "email-not-verified" };
  if (claims.hd !== UC_DAVIS_DOMAIN) return { ok: false, reason: "wrong-domain" };
  if (typeof claims.email !== "string" || !UC_DAVIS_EMAIL.test(claims.email)) return { ok: false, reason: "wrong-email" };
  if (typeof claims.sub !== "string" || !GOOGLE_SUB.test(claims.sub)) return { ok: false, reason: "bad-subject" };
  return { ok: true, sub: claims.sub, email: claims.email };
}

/** A lookup record's `uid` is usable only if it's a plain account ID. Anything else is an error, never a new account. */
export function isValidAccountId(uid: unknown): uid is string {
  return typeof uid === "string" && ACCOUNT_ID.test(uid);
}

/** The Google client ID the route checks the proof's audience against, or null when it isn't set. */
export function configuredClientId(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Reads at most `max` bytes of a request body. Returns null as soon as the body (or its declared length)
 * is larger, without reading the rest.
 */
export async function readLimitedText(request: Request, max = MAX_BODY_BYTES): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

/** The Google ID token from a `{ "credential": "..." }` JSON body, or null. */
export function parseCredential(text: string): string | null {
  let body: unknown;
  try { body = JSON.parse(text); } catch { return null; }
  const credential = (typeof body === "object" && body !== null ? (body as Record<string, unknown>).credential : undefined);
  if (typeof credential !== "string" || !credential || credential.length > MAX_CREDENTIAL_LENGTH) return null;
  return credential;
}
