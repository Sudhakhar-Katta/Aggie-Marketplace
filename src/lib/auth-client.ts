/** Maps a Firebase/auth error (or a thrown Error) to a friendly, second-person message. */
export function authError(error: unknown): string {
  const code = (error as { code?: string }).code;
  if (code === "auth/invalid-credential") return "That email and password combination didn’t work. Please try again.";
  if (code === "auth/email-already-in-use") return "An account already uses that email. Sign in or reset your password.";
  if (code === "auth/too-many-requests") return "Too many attempts. Please wait a little before trying again.";
  if (code === "auth/network-request-failed") return "Unable to connect. Check your internet connection and try again.";
  if (code === "auth/weak-password") return "Choose a stronger password with at least 12 characters.";
  return code ? "Unable to complete sign-in. Check that email/password sign-in is enabled for this Firebase project." : (error as Error).message;
}
