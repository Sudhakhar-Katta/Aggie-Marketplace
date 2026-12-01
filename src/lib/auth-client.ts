import type { User } from "firebase/auth";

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

/** Matches COOLDOWN_MS in /api/auth/send-verification. */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Asks the server to email this account its verification link. "recent" means one already went out in the
 * last minute (429). Anything else throws a message to show: never report an email the server didn't send.
 */
export async function requestVerificationEmail(user: User): Promise<"sent" | "recent" | "verified"> {
  const headers = { Authorization: `Bearer ${await user.getIdToken()}` };
  const response = await fetch("/api/auth/send-verification", { method: "POST", headers })
    .catch(() => { throw new Error("Unable to connect. Check your internet connection and try again."); });
  if (response.ok) return "sent";
  if (response.status === 429) return "recent";
  if (response.status === 409) return "verified";
  const body = await response.json().catch(() => ({}));
  throw new Error(body.error ?? "We couldn't send the verification email. Please try again shortly.");
}
