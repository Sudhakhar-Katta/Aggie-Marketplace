/**
 * Local development against the Firebase emulators only. Imported solely behind a build-time check
 * (see google-sign-in.tsx), so production bundles don't contain it.
 */

const base64url = (value: string) => btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * An unsigned custom token with the same mark /api/auth/google adds. The Auth emulator accepts unsigned
 * tokens; real Firebase refuses them. The server needs no shortcut for this.
 */
export function emulatorCustomToken(uid: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const header = { alg: "none", typ: "JWT" };
  const payload = {
    iss: "firebase-auth-emulator@example.com", sub: "firebase-auth-emulator@example.com",
    aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    iat: nowSeconds, exp: nowSeconds + 3600, uid, claims: { ucdavis: true },
  };
  return `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}.`;
}
