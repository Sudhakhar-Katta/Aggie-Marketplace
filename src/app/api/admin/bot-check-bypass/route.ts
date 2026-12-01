import { BYPASS_DAILY_LIMIT, grantBypass } from "@/lib/bot-check-bypass";
import { isStudent, isUcDavisEmail } from "@/lib/domain";
import { adminServices } from "@/lib/firebase-admin";

// A moderator lets one refused student past the bot check on verification emails for 24 hours (/admin).
export const runtime = "nodejs";
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const idToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!idToken) return fail(401, "Please sign in again.");
  try {
    const { auth, db } = adminServices();
    let caller;
    try { caller = await auth.verifyIdToken(idToken, true); } catch { return fail(401, "Please sign in again."); }
    // The same check as admin() in firestore.rules.
    if (!isStudent(caller.email, caller.email_verified === true) || !(await db.doc(`admins/${caller.uid}`).get()).exists) return fail(403, "Only moderators can do this.");
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!isUcDavisEmail(email)) return fail(400, "Enter the student's @ucdavis.edu email address.");
    const student = await auth.getUserByEmail(email).catch(error => {
      if (error.code === "auth/user-not-found") return null;
      throw error;
    });
    if (!student) return fail(404, "No account uses that email. Ask the student to create one first.");
    if (student.emailVerified) return fail(409, "That student's email is already verified.");
    if (!await grantBypass(db, student.uid, caller.uid)) return fail(429, `You've allowed the most students you can today (${BYPASS_DAILY_LIMIT}). Try again tomorrow.`);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("bot-check-bypass:", (error as Error).message);
    return fail(500, "We couldn't allow this student. Please try again.");
  }
}
