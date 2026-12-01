import type { User } from "firebase/auth";
import { getAppCheckToken } from "./firebase.ts";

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
 * Asks the server to email this account its verification link. Only a 200 means an email went out; for anything
 * else, `message` is the server's explanation. Throws if the server can't be reached.
 */
export async function requestVerificationEmail(user: User): Promise<{ status: number; message: string }> {
  const [idToken, appCheckToken] = await Promise.all([user.getIdToken(), getAppCheckToken()]);
  const headers = { Authorization: `Bearer ${idToken}`, ...(appCheckToken && { "X-Firebase-AppCheck": appCheckToken }) };
  const response = await fetch("/api/auth/send-verification", { method: "POST", headers })
    .catch(() => { throw new Error("Unable to connect. Check your internet connection and try again."); });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, message: body.error ?? "We couldn't send the verification email. Wait a minute and try again." };
}
