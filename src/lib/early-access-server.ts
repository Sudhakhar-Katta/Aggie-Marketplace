// /api/early-access: invite-only early selling (src/lib/early-access.ts). Server only.
// Logs one fixed reason per refused request, never a code, a label or a token.
import type { DocumentData, Firestore } from "firebase-admin/firestore";
import { hasUcDavisAccess, type AccessToken } from "./access.ts";
import { decideRedeem, isWellFormedCode, nextAttempts, normalizeCode, redeemMessages, tooManyAttempts, validateNewInvite, type InviteCode, type RedeemOutcome } from "./early-access.ts";

export const noStore = { "Cache-Control": "private, no-store" };
const SIGN_IN_WITH_GOOGLE = "Sign in with UC Davis Google to continue.";
const UNAVAILABLE = "Invites aren't working right now. Try again in a minute.";
const MAX_BODY_BYTES = 2048;

export interface InviteSummary extends InviteCode { code: string }

/** Everything the handler reads or writes. The Firestore version is below; tests pass a fake one. */
export interface EarlyAccessStore {
  hasAccess(uid: string): Promise<boolean>;
  isAdmin(uid: string): Promise<boolean>;
  /** Wrong-code attempts, or null when there are none. */
  attempts(uid: string): Promise<{ count: number; windowStart: number } | null>;
  recordFailure(uid: string, now: number): Promise<void>;
  /** Atomically: read the code and the student's access, decide, and on "granted" save access and count the use. */
  redeem(uid: string, code: string, now: number): Promise<RedeemOutcome>;
  /** False when the code already exists. */
  createInvite(code: string, invite: InviteCode): Promise<boolean>;
  listInvites(): Promise<InviteSummary[]>;
  setDisabled(code: string, disabled: boolean): Promise<boolean>;
}

export interface EarlyAccessDeps {
  /** Throws for a bad token; null when tokens can't be checked (Firebase Admin not set up). */
  verifyToken(token: string): Promise<(AccessToken & { uid: string }) | null>;
  store: EarlyAccessStore | null;
  /** Account IDs with early access from the hosting config (EARLY_ACCESS_UIDS), never matched by email. */
  allowlist?: ReadonlySet<string>;
  /**
   * Launch admins from the hosting config (EARLY_ACCESS_ADMIN_UIDS): like moderators for early access only. They see
   * everything before launch and manage invites. This doesn't give Firestore moderator powers (admins/{uid} does).
   */
  adminlist?: ReadonlySet<string>;
  newCode(): string;
  now(): number;
  log?(line: string): void;
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return null;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return null;
    const body = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch { return null; }
}

export async function handleEarlyAccess(request: Request, deps: EarlyAccessDeps): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });
  const fail = (reason: string, error: string, status: number) => { log(`early-access: refused (${reason})`); return reply({ error }, status); };

  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return fail("no-token", "Student sign-in required.", 401);
  let identity;
  try { identity = await deps.verifyToken(token); } catch { return fail("bad-token", "Sign in again to continue.", 401); }
  if (!identity || !deps.store) return fail("unavailable", UNAVAILABLE, 503);
  if (!hasUcDavisAccess(identity)) return fail("not-ucdavis-google", SIGN_IN_WITH_GOOGLE, 403);
  const { uid } = identity;
  const store = deps.store;
  const launchAdmin = deps.adminlist?.has(uid) ?? false;
  const listed = launchAdmin || (deps.allowlist?.has(uid) ?? false);
  const isModerator = async () => launchAdmin || await store.isAdmin(uid);

  try {
    if (request.method === "GET") {
      const [admin, access] = await Promise.all([isModerator(), store.hasAccess(uid)]);
      return reply({ access: admin || access || listed, admin });
    }
    const body = await readBody(request);
    if (!body) return fail("bad-body", "Invalid request.", 400);

    if (body.action === "redeem") {
      if (listed) return reply({ access: true, outcome: "already", message: redeemMessages.already });
      const now = deps.now();
      if (tooManyAttempts(await store.attempts(uid), now)) return fail("too-many", "Too many wrong codes. Try again in an hour.", 429);
      const code = normalizeCode(body.code);
      const outcome: RedeemOutcome = isWellFormedCode(code) ? await store.redeem(uid, code, now) : "unknown";
      if (outcome === "unknown") await store.recordFailure(uid, now);
      const ok = outcome === "granted" || outcome === "already";
      if (!ok) log(`early-access: refused (${outcome})`);
      return reply({ access: ok, outcome, message: redeemMessages[outcome] }, ok ? 200 : 400);
    }

    // Everything else is for moderators.
    if (!(await isModerator())) return fail("not-admin", "Only moderators can manage invites.", 403);
    if (body.action === "list") return reply({ invites: await store.listInvites() });
    if (body.action === "create") {
      const valid = validateNewInvite(body);
      if ("error" in valid) return reply({ error: valid.error }, 400);
      const invite: InviteCode = { ...valid, uses: 0, disabled: false, createdAt: deps.now(), createdBy: uid };
      // A clash is very unlikely (29^8 codes); try a few times anyway.
      for (let tries = 0; tries < 3; tries++) {
        const code = deps.newCode();
        if (await store.createInvite(code, invite)) return reply({ invite: { code, ...invite } });
      }
      return fail("code-clash", UNAVAILABLE, 503);
    }
    if (body.action === "disable" || body.action === "enable") {
      const code = normalizeCode(body.code);
      if (!isWellFormedCode(code) || !(await store.setDisabled(code, body.action === "disable"))) return reply({ error: "No invite with that code." }, 404);
      return reply({ ok: true });
    }
    return fail("bad-action", "Invalid request.", 400);
  } catch {
    return fail("store-error", UNAVAILABLE, 503);
  }
}

const toInvite = (data: DocumentData | undefined): InviteCode | null => data ? {
  label: String(data.label ?? ""), maxUses: Number(data.maxUses ?? 0), uses: Number(data.uses ?? 0),
  disabled: data.disabled === true, createdAt: Number(data.createdAt ?? 0), createdBy: String(data.createdBy ?? ""),
} : null;

/** The real store: `inviteCodes/{code}`, `earlyAccess/{uid}`, `earlyAccessAttempts/{uid}` and `admins/{uid}`. */
/** "uid1, uid2" → the set of account IDs. Firebase uids are 1-128 characters; anything else is dropped. */
export function parseAllowlist(raw: string | undefined): Set<string> {
  return new Set((raw ?? "").split(/[\s,]+/).filter(id => /^[A-Za-z0-9_-]{1,128}$/.test(id)));
}

export function firestoreEarlyAccessStore(db: Firestore): EarlyAccessStore {
  const invites = db.collection("inviteCodes");
  const access = db.collection("earlyAccess");
  const attempts = db.collection("earlyAccessAttempts");
  return {
    async hasAccess(uid) { return (await access.doc(uid).get()).exists; },
    async isAdmin(uid) { return (await db.collection("admins").doc(uid).get()).exists; },
    async attempts(uid) {
      const data = (await attempts.doc(uid).get()).data();
      return data ? { count: Number(data.count ?? 0), windowStart: Number(data.windowStart ?? 0) } : null;
    },
    async recordFailure(uid, now) {
      await db.runTransaction(async tx => {
        const ref = attempts.doc(uid);
        const data = (await tx.get(ref)).data();
        tx.set(ref, nextAttempts(data ? { count: Number(data.count ?? 0), windowStart: Number(data.windowStart ?? 0) } : null, now));
      });
    },
    async redeem(uid, code, now) {
      return db.runTransaction(async tx => {
        const inviteRef = invites.doc(code), accessRef = access.doc(uid);
        const [inviteSnap, accessSnap] = await Promise.all([tx.get(inviteRef), tx.get(accessRef)]);
        const invite = toInvite(inviteSnap.data());
        const outcome = decideRedeem(invite, accessSnap.exists);
        if (outcome === "granted" && invite) {
          tx.update(inviteRef, { uses: invite.uses + 1 });
          tx.create(accessRef, { code, grantedAt: now });
        }
        return outcome;
      });
    },
    async createInvite(code, invite) {
      try { await invites.doc(code).create(invite); return true; }
      catch (error) { if ((error as { code?: number }).code === 6) return false; throw error; } // 6 = ALREADY_EXISTS
    },
    async listInvites() {
      const snapshot = await invites.orderBy("createdAt", "desc").limit(100).get();
      return snapshot.docs.map(doc => ({ code: doc.id, ...toInvite(doc.data())! }));
    },
    async setDisabled(code, disabled) {
      const ref = invites.doc(code);
      if (!(await ref.get()).exists) return false;
      await ref.update({ disabled });
      return true;
    },
  };
}
