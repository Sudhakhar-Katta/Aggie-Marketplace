/**
 * The one access check for Aggie Marketplace. It mirrors `student()` in firestore.rules and storage.rules:
 *
 *   request.auth.token.firebase.sign_in_provider == 'custom' && request.auth.token.ucdavis == true
 *
 * Only POST /api/auth/google creates custom tokens with `ucdavis: true`, and only after checking a UC Davis
 * Google sign-in. Both parts are needed: a permanent `ucdavis` claim on a password or Google account fails the
 * sign-in type check. It takes the whole decoded token (the server's DecodedIdToken, or the client's
 * IdTokenResult.claims) so a caller can't leave out part of the check. Never use the token's email for access.
 */
export interface AccessToken {
  firebase?: { sign_in_provider?: unknown } | null;
  ucdavis?: unknown;
}

export function hasUcDavisAccess(token: AccessToken | null | undefined): boolean {
  if (!token || typeof token !== "object") return false;
  const firebase = token.firebase;
  return typeof firebase === "object" && firebase !== null
    && firebase.sign_in_provider === "custom"
    && token.ucdavis === true;
}
