/** Maps a Firebase/auth error (or a thrown Error) to a friendly, second-person message. Never includes a token. */
export function authError(error: unknown): string {
  const code = (error as { code?: string }).code;
  if (code === "auth/user-disabled") return "This account has been turned off. Contact the site team if you think this is a mistake.";
  if (code === "auth/too-many-requests") return "Too many attempts. Please wait a little before trying again.";
  if (code === "auth/network-request-failed") return "Unable to connect. Check your internet connection and try again.";
  if (code === "auth/invalid-custom-token" || code === "auth/custom-token-mismatch") return "That sign-in didn't work. Please try again.";
  return code ? "Unable to complete sign-in. Please try again." : (error as Error).message;
}

/** For a failed save (onboarding, name): one plain sentence, never Firebase's own message. */
export const SAVE_ERROR = "Couldn't save. Check your connection and try again.";
export function saveError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === "permission-denied" || code === "unauthenticated" || code === "auth/requires-recent-login") return "Couldn't save because you're signed out. Sign in again and try again.";
  return SAVE_ERROR;
}
