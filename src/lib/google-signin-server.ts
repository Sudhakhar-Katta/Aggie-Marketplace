import { randomBytes } from "node:crypto";
import type { OAuth2Client } from "google-auth-library";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { checkGoogleClaims, configuredClientId, GOOGLE_ACCOUNTS, GOOGLE_ISSUERS, isValidAccountId, parseCredential, readLimitedText } from "./google-signin.ts";

/**
 * POST /api/auth/google: turns a checked UC Davis Google sign-in into a Firebase custom token marked `ucdavis: true`.
 * The checks run in the plan's order (google-only-signin-plan.md, "What the server checks"):
 *   1. client ID set (before looking at the proof), then the Firebase server tools  → 503
 *   2. Google's keys downloaded (→ 503), then signature, issuer, expiry and audience (→ 401)
 *   3. email_verified === true, hd === "ucdavis.edu", email exactly x@ucdavis.edu   → 403
 *   4. one Firestore transaction on googleAccounts/{sub}                            → 500
 *   5. createCustomToken(uid, { ucdavis: true }), sent with Cache-Control: no-store  → 503 if signing fails
 * Never log the proof, the custom token, the email or library error messages (some contain the whole token).
 */

export interface GoogleSignInLog { info: (message: string) => void; warn: (message: string) => void }

export interface GoogleSignInDeps {
  /** One OAuth2Client reused for every request, so Google's downloaded keys stay cached. */
  oauthClient: Pick<OAuth2Client, "getFederatedSignonCertsAsync" | "verifySignedJwtWithCertsAsync">;
  /**
   * The Google client ID. Next inlines NEXT_PUBLIC_ values at build time, even in server code, so
   * NEXT_PUBLIC_GOOGLE_CLIENT_ID must be set at BUILD and RUNTIME; a build without it returns 503 until rebuilt.
   */
  clientId: () => string | undefined;
  /** `adminServices()`: refuses emulator settings in production. */
  services: () => { db: Firestore; auth: Pick<Auth, "createCustomToken"> };
  log?: GoogleSignInLog;
  newUid?: () => string;
  now?: () => number;
}

const HEADERS = { "Cache-Control": "no-store" };
const json = (body: unknown, status: number) => Response.json(body, { status, headers: HEADERS });

/** A random 28-character account ID. Never derived from the Google account ID, because other students can see account IDs. */
export function randomAccountId(): string {
  return randomBytes(21).toString("base64url");
}

class LookupError extends Error {}

export function createGoogleSignInHandler(deps: GoogleSignInDeps) {
  const log = deps.log ?? { info: (m: string) => console.info(m), warn: (m: string) => console.warn(m) };
  const newUid = deps.newUid ?? randomAccountId;
  const now = deps.now ?? Date.now;
  const refuse = (status: number, reason: string, error: string) => { log.warn(`google-signin: refused (${reason})`); return json({ error }, status); };

  return async function POST(request: Request): Promise<Response> {
    // 1. Without a client ID the library would accept a proof made for any app, so check it before anything else.
    const clientId = configuredClientId(deps.clientId());
    if (!clientId) return refuse(503, "client-id-missing", "UC Davis sign-in isn't set up on this server yet.");
    let services: ReturnType<GoogleSignInDeps["services"]>;
    try { services = deps.services(); }
    catch { return refuse(503, "server-config", "Sign-in is unavailable right now. Please try again later."); }

    const text = await readLimitedText(request).catch(() => null);
    if (text === null) return refuse(413, "body-too-large", "Request too large.");
    const credential = parseCredential(text);
    if (!credential) return refuse(400, "bad-request", "Sign in with Google to continue.");

    // 2. Download Google's keys as their own step: an outage here is our problem (503), not a bad proof (401).
    let certs: Awaited<ReturnType<GoogleSignInDeps["oauthClient"]["getFederatedSignonCertsAsync"]>>["certs"];
    try { certs = (await deps.oauthClient.getFederatedSignonCertsAsync()).certs; }
    catch { return refuse(503, "google-keys-unavailable", "Google sign-in is unavailable right now. Please try again in a few minutes."); }
    let payload: unknown;
    try { payload = (await deps.oauthClient.verifySignedJwtWithCertsAsync(credential, certs, clientId, GOOGLE_ISSUERS)).getPayload(); }
    catch { return refuse(401, "invalid-google-token", "Google couldn't confirm that sign-in. Please try again."); }

    // 3. A verified UC Davis Google account.
    const claims = checkGoogleClaims(payload);
    if (!claims.ok) return refuse(403, claims.reason, "Use your UC Davis Google account (@ucdavis.edu) to sign in.");

    // 4. Find or create this Google account's private account ID, in one transaction so simultaneous first sign-ins agree.
    let uid: string;
    try {
      const ref = services.db.collection(GOOGLE_ACCOUNTS).doc(claims.sub);
      uid = await services.db.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (snapshot.exists) {
          const record = snapshot.data() ?? {};
          // Never fall back to a new account: that would split a person from their listings, chats and any ban.
          if (!isValidAccountId(record.uid)) throw new LookupError("invalid lookup record");
          if (record.email !== claims.email) transaction.update(ref, { email: claims.email });
          return record.uid;
        }
        const created = newUid();
        transaction.create(ref, { uid: created, email: claims.email, createdAt: now() });
        return created;
      });
    } catch (error) {
      return refuse(500, error instanceof LookupError ? "lookup-invalid" : "lookup-failed", "Sign-in failed. Please try again, or contact the site team if it keeps happening.");
    }

    // 5. The mark is a developer claim on this sign-in only; it's never set as a permanent claim on the account.
    let token: string;
    try { token = await services.auth.createCustomToken(uid, { ucdavis: true }); }
    catch { return refuse(503, "signing-failed", "Sign-in is unavailable right now. Please try again later."); }
    log.info(`google-signin: ok ${uid}`);
    return json({ token }, 200);
  };
}
