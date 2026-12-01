import { createHash } from "node:crypto";
import type { AppCheck } from "firebase-admin/app-check";
import { FieldValue, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";
import { Resend } from "resend";
import { hasBypass } from "@/lib/bot-check-bypass";
import { isUcDavisEmail } from "@/lib/domain";
import { adminServices } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const COOLDOWN_MS = 60_000;
// Emails per UTC day. Sign-up is open, so these stop it being used to flood someone's inbox or use up the Resend
// quota (free plan: 100 a day, 3,000 a month).
const ADDRESS_DAILY_LIMIT = 5;
const SITE_DAILY_LIMIT = 90;
// Emails to the contact about students the bot check refused. Bots can get refused on purpose, so this is limited
// too. With SITE_DAILY_LIMIT, it has to stay under Resend's 100 a day.
const CONTACT_DAILY_LIMIT = 5;
const COOLING_DOWN = "A link was requested in the last minute. Check your inbox and spam folder. If it isn't there, wait a minute and try again.";
const ADDRESS_LIMITED = `We've emailed the most links we can to this address today (${ADDRESS_DAILY_LIMIT}). Check your inbox and spam folder, or try again tomorrow.`;
const SITE_LIMITED = "We can't send any more verification emails today. Your account is saved. Please try again tomorrow.";
const SEND_FAILED = "We couldn't send the verification email. Wait a minute and try again. If it keeps failing, ask the site admin for help.";
const NOT_SET_UP = "Verification emails aren't set up yet, so we couldn't send yours. Your account is saved. Ask the site admin to finish setting up email, then come back and try again.";
// The refresh matters: after App Check refuses a browser, its SDK won't ask again for a day unless the page is reloaded.
const NOT_CONFIRMED = "We couldn't confirm this request came from our site. Turn off any ad or script blocker for this site, then refresh the page to try again. If it still doesn't work, try another browser or network.";
const CONTACT_EMAILED = "We've also emailed a site admin, who may be able to help.";
const ASK_ADMIN = "If that doesn't work either, ask the site admin for help.";
const fail = (status: number, error: string) => Response.json({ error }, { status });

/** "ok", or why the bot check failed. `consume` makes each token work once, so a copied one can't cover many accounts. */
async function checkAppCheck(appCheck: AppCheck, token: string | null): Promise<string> {
  if (!token) return "missing";
  try { return (await appCheck.verifyToken(token, { consume: true })).alreadyConsumed ? "reused" : "ok"; }
  catch (error) { return `invalid (${(error as { code?: string }).code ?? "unknown"})`; }
}

/**
 * Emails BOT_CHECK_CONTACT_EMAIL about a refused student, at most once per account and CONTACT_DAILY_LIMIT times per
 * UTC day. Returns true only if that email was sent, now or earlier today. It's plain text, so the address can't add HTML.
 * Temporary: it goes to one team member until there's a real support contact (README "Current limits").
 */
async function emailContact(db: Firestore, uid: string, email: string): Promise<boolean> {
  const to = process.env.BOT_CHECK_CONTACT_EMAIL;
  if (!to) return false;
  try {
    const ref = db.collection("emailVerifications").doc("refused");
    const earlier = await db.runTransaction(async tx => {
      const day = new Date().toISOString().slice(0, 10), record = await tx.get(ref);
      const today: { uids: string[]; sent: string[] } = record.get("day") === day ? { uids: record.get("uids"), sent: record.get("sent") } : { uids: [], sent: [] };
      if (today.uids.includes(uid) || today.uids.length >= CONTACT_DAILY_LIMIT) return today.sent.includes(uid);
      tx.set(ref, { day, uids: [...today.uids, uid], sent: today.sent });
      return null;
    });
    if (earlier !== null) return earlier;
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.RESEND_FROM_EMAIL!, to, subject: "Aggie Marketplace: the bot check refused a student",
      text: `The bot check stopped a verification email to ${email}.

It could be a bot or a real student. If you know they're a real student, sign in as a moderator, open /admin on the site and allow that address for 24 hours. Then ask them to refresh the page.

You'll get at most one of these per account and ${CONTACT_DAILY_LIMIT} in total each UTC day.`,
    });
    if (error) throw new Error(`Resend rejected the email: ${error.name} ${error.message}`);
    await ref.update({ sent: FieldValue.arrayUnion(uid) });
    return true;
  } catch (error) {
    console.error("send-verification: couldn't email the contact:", (error as Error).message);
    return false;
  }
}

export async function POST(request: Request) {
  const idToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!idToken) return fail(401, "Please sign in again.");
  let admin: ReturnType<typeof adminServices>;
  try { admin = adminServices(); } catch (error) { console.error("send-verification:", (error as Error).message); return fail(500, SEND_FAILED); }
  const { auth, db, appCheck } = admin;
  let uid: string;
  try { uid = (await auth.verifyIdToken(idToken, true)).uid; } catch { return fail(401, "Please sign in again."); }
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
    // Bot check (README "Bot check"). It runs after the checks above, so they don't use up a token, and before the
    // counters, so a refused request doesn't count toward them. If App Check itself is down, "enforce" refuses too:
    // the SDK reports some outages the same way as a bad token.
    const mode = process.env.APP_CHECK_MODE;
    if (!emulator && (mode === "report" || mode === "enforce")) {
      const result = await checkAppCheck(appCheck, request.headers.get("X-Firebase-AppCheck"));
      console.info("send-verification: app-check", result);
      if (mode === "enforce" && result !== "ok") {
        if (!await hasBypass(db, uid)) return fail(403, `${NOT_CONFIRMED} ${await emailContact(db, uid, user.email) ? CONTACT_EMAILED : ASK_ADMIN}`);
        console.info("send-verification: allowed by a moderator bypass");
      }
    }
    // Keyed by inbox, not uid: an account can be deleted and recreated, and a+1@ and a+2@ usually share an inbox.
    // Hashed so the records don't list addresses.
    const inbox = user.email.toLowerCase().replace(/\+[^@]*@/, "@");
    const records = db.collection("emailVerifications");
    const addressRef = records.doc(createHash("sha256").update(inbox).digest("hex"));
    const siteRef = records.doc("site");
    const limited = await db.runTransaction(async tx => {
      const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
      const countToday = (record: DocumentSnapshot): number => record.get("day") === day ? record.get("count") : 0;
      const [address, site] = await tx.getAll(addressRef, siteRef);
      if (now - (address.get("lastAttemptAt") ?? 0) < COOLDOWN_MS) return COOLING_DOWN;
      if (countToday(address) >= ADDRESS_DAILY_LIMIT) return ADDRESS_LIMITED;
      if (countToday(site) >= SITE_DAILY_LIMIT) return SITE_LIMITED;
      tx.set(addressRef, { lastAttemptAt: now, day, count: countToday(address) + 1 });
      tx.set(siteRef, { day, count: countToday(site) + 1 });
      return null;
    });
    if (limited) return fail(429, limited);
    let failure = { status: 502, message: SEND_FAILED };
    try {
      const link = await auth.generateEmailVerificationLink(user.email);
      if (emulator) { console.info(`send-verification: emulator link for ${user.email}: ${link}`); return Response.json({ ok: true }); }
      const href = link.replace(/&/g, "&amp;");
      const { error } = await new Resend(RESEND_API_KEY).emails.send({
        from: RESEND_FROM_EMAIL!, to: user.email, subject: "Verify your UC Davis email for Aggie Marketplace",
        html: `<p>Confirm your UC Davis email to start using Aggie Marketplace:</p><p><a href="${href}">Verify my email</a></p><p>If you didn't create an account, you can ignore this email.</p>`,
        text: `Confirm your UC Davis email to start using Aggie Marketplace:\n\n${link}\n\nIf you didn't create an account, you can ignore this email.`,
      });
      if (error) {
        // 401/403: the key or the sending domain isn't set up (or was turned off), so trying again won't help.
        if (error.statusCode === 401 || error.statusCode === 403) failure = { status: 503, message: NOT_SET_UP };
        throw new Error(`Resend rejected the email: ${error.name} ${error.message}`);
      }
      return Response.json({ ok: true });
    } catch (error) {
      console.error("send-verification: send failed:", (error as Error).message);
      // Give back the day's allowance but keep the cooldown, so a failing send can't be retried in a loop.
      await Promise.all([addressRef, siteRef].map(ref => ref.update({ count: FieldValue.increment(-1) })));
      return fail(failure.status, failure.message);
    }
  } catch (error) {
    console.error("send-verification: unexpected error:", (error as Error).message);
    return fail(500, SEND_FAILED);
  }
}
