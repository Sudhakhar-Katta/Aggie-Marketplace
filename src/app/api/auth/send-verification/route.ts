import { Resend } from "resend";
import { isUcDavisEmail } from "@/lib/domain";
import { adminServices } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const COOLDOWN_MS = 60_000;
const SEND_FAILED = "We couldn't send the verification email. Please try again shortly.";
const NOT_SET_UP = "Verification emails aren't set up yet, so we couldn't send yours. Your account is saved. Ask the site admin to finish setting up email, then come back and try again.";
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const idToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!idToken) return fail(401, "Please sign in again.");
  let admin: ReturnType<typeof adminServices>;
  try { admin = adminServices(); } catch (error) { console.error("send-verification:", (error as Error).message); return fail(500, SEND_FAILED); }
  const { auth, db } = admin;
  let uid: string;
  try { uid = (await auth.verifyIdToken(idToken)).uid; } catch { return fail(401, "Please sign in again."); }
  try {
    const user = await auth.getUser(uid);
    if (!user.email || !isUcDavisEmail(user.email)) return fail(403, "Use your @ucdavis.edu email address.");
    if (user.emailVerified) return fail(409, "Your email is already verified.");
    const emulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
    const { RESEND_API_KEY, RESEND_FROM_EMAIL } = process.env;
    if (!emulator && (!RESEND_API_KEY || !RESEND_FROM_EMAIL)) {
      console.error("send-verification: RESEND_API_KEY and RESEND_FROM_EMAIL must be set on the server.");
      return fail(503, NOT_SET_UP);
    }
    const ref = db.doc(`emailVerifications/${uid}`);
    const allowed = await db.runTransaction(async tx => {
      const now = Date.now();
      const lastSentAt = (await tx.get(ref)).get("lastSentAt");
      if (typeof lastSentAt === "number" && now - lastSentAt < COOLDOWN_MS) return false;
      tx.set(ref, { lastSentAt: now });
      return true;
    });
    if (!allowed) return fail(429, "Please wait a minute before requesting another email.");
    try {
      const link = await auth.generateEmailVerificationLink(user.email);
      if (emulator) { console.info(`send-verification: emulator link for ${user.email}: ${link}`); return Response.json({ ok: true }); }
      const href = link.replace(/&/g, "&amp;");
      const { error } = await new Resend(RESEND_API_KEY).emails.send({
        from: RESEND_FROM_EMAIL!, to: user.email, subject: "Verify your UC Davis email for Aggie Marketplace",
        html: `<p>Confirm your UC Davis email to start using Aggie Marketplace:</p><p><a href="${href}">Verify my email</a></p><p>If you didn't create an account, you can ignore this email.</p>`,
        text: `Confirm your UC Davis email to start using Aggie Marketplace:\n\n${link}\n\nIf you didn't create an account, you can ignore this email.`,
      });
      if (error) throw new Error(`Resend rejected the email: ${error.name} ${error.message}`);
      return Response.json({ ok: true });
    } catch (error) {
      console.error("send-verification: nothing was sent:", (error as Error).message);
      await ref.delete(); // nothing went out, so a retry shouldn't hit the cooldown
      return fail(502, SEND_FAILED);
    }
  } catch (error) {
    console.error("send-verification: unexpected error:", (error as Error).message);
    return fail(500, SEND_FAILED);
  }
}
