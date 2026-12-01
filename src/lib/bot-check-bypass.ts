import type { Firestore } from "firebase-admin/firestore";

// Lets a moderator exempt one student from the bot check on verification emails (README "Bot check"). It skips only
// that check: the student still has to open the emailed link, and the email limits still apply.
const BYPASS_MS = 24 * 60 * 60 * 1000;
/** Per moderator, per UTC day, in case someone gets into a moderator's account. */
export const BYPASS_DAILY_LIMIT = 10;

// One record per bypass: who allowed whom, and when. Only the server can read or write them (firestore.rules).
const bypasses = (db: Firestore) => db.collection("botCheckBypasses");

export async function hasBypass(db: Firestore, uid: string): Promise<boolean> {
  // Filtered by expiry here instead of in the query, which would need an index.
  const { docs } = await bypasses(db).where("uid", "==", uid).get();
  return docs.some(bypass => bypass.get("expiresAt") > Date.now());
}

/** Returns false if this moderator has reached today's limit. */
export async function grantBypass(db: Firestore, uid: string, grantedBy: string): Promise<boolean> {
  return db.runTransaction(async tx => {
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    const today = await tx.get(bypasses(db).where("grantedBy", "==", grantedBy).where("day", "==", day));
    if (today.size >= BYPASS_DAILY_LIMIT) return false;
    tx.set(bypasses(db).doc(), { uid, grantedBy, grantedAt: now, expiresAt: now + BYPASS_MS, day });
    return true;
  });
}
