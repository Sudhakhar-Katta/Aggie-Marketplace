/**
 * Invite-only early selling (Satya, 2026-12-20: "early selling should be accessible via invite only, not to the
 * public"). Before launch, only students who redeemed an invite code (and moderators) can list. Shared by the
 * browser and the server, so it holds no secrets. Pure and unit-tested.
 *
 * Codes live in `inviteCodes/{code}` and redeemed access in `earlyAccess/{uid}`. Only the server (Admin SDK, through
 * /api/early-access) reads or writes them; firestore.rules denies clients both.
 */

/** No 0/O, 1/I/L or 5/S, so a code read aloud or typed from a phone comes out right. */
export const CODE_ALPHABET = "2346789ABCDEFGHJKMNPQRTUVWXYZ";
export const CODE_LENGTH = 8;
export const MAX_USES_LIMIT = 200;
export const MAX_LABEL_LENGTH = 60;

/** "abcd-efgh " → "ABCDEFGH". Spaces and dashes are only there for reading. */
export function normalizeCode(raw: unknown): string {
  return typeof raw === "string" ? raw.toUpperCase().replace(/[\s-]/g, "") : "";
}

export function isWellFormedCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every(char => CODE_ALPHABET.includes(char));
}

/** "ABCDEFGH" → "ABCD-EFGH", how codes are shown. */
export function formatCode(code: string): string {
  return code.length === CODE_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** A new code from random bytes (crypto.getRandomValues on either side). Rejection sampling keeps it uniform. */
export function codeFromRandom(randomBytes: (count: number) => Uint8Array): string {
  const limit = 256 - (256 % CODE_ALPHABET.length);
  let code = "";
  while (code.length < CODE_LENGTH) {
    for (const byte of randomBytes(16)) {
      if (byte < limit) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
      if (code.length === CODE_LENGTH) break;
    }
  }
  return code;
}

/** The link a moderator shares: it carries the code, so the student never types it. */
export function invitePath(code: string): string {
  return `/invite?code=${encodeURIComponent(formatCode(code))}`;
}

export interface InviteCode {
  label: string;
  maxUses: number;
  uses: number;
  disabled: boolean;
  createdAt: number;
  createdBy: string;
}

export type RedeemOutcome = "granted" | "already" | "unknown" | "used-up" | "disabled";

/** What redeeming `code` does, given the code's record (null when there's none) and whether the student already has access. */
export function decideRedeem(invite: InviteCode | null, hasAccess: boolean): RedeemOutcome {
  if (hasAccess) return "already";
  if (!invite) return "unknown";
  if (invite.disabled) return "disabled";
  if (invite.uses >= invite.maxUses) return "used-up";
  return "granted";
}

export const redeemMessages: Record<RedeemOutcome, string> = {
  granted: "You're in. You can list furniture now.",
  already: "You already have early access.",
  unknown: "That invite code doesn't work. Check it and try again.",
  "used-up": "That invite has been used up. Ask whoever sent it for a new one.",
  disabled: "That invite has been switched off. Ask whoever sent it for a new one.",
};

/** A moderator's new invite: a label to remember who it's for, and how many students can use it. */
export function validateNewInvite(body: { label?: unknown; maxUses?: unknown }): { label: string; maxUses: number } | { error: string } {
  const label = typeof body.label === "string" ? body.label.trim().replace(/\s+/g, " ") : "";
  if (!label || label.length > MAX_LABEL_LENGTH) return { error: `Give the invite a name of up to ${MAX_LABEL_LENGTH} characters, like "Roommates" or "Ski club".` };
  const maxUses = typeof body.maxUses === "number" ? body.maxUses : NaN;
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > MAX_USES_LIMIT) return { error: `Uses must be a whole number from 1 to ${MAX_USES_LIMIT}.` };
  return { label, maxUses };
}

/** Wrong codes allowed per student per hour, so codes can't be guessed. */
export const MAX_FAILED_ATTEMPTS = 10;
export const ATTEMPT_WINDOW_MS = 60 * 60 * 1000;

/** The attempt counter after one more wrong code, starting a fresh window once the old one has passed. */
export function nextAttempts(previous: { count: number; windowStart: number } | null, now: number): { count: number; windowStart: number } {
  if (!previous || now - previous.windowStart >= ATTEMPT_WINDOW_MS) return { count: 1, windowStart: now };
  return { count: previous.count + 1, windowStart: previous.windowStart };
}

export function tooManyAttempts(attempts: { count: number; windowStart: number } | null, now: number): boolean {
  return !!attempts && now - attempts.windowStart < ATTEMPT_WINDOW_MS && attempts.count >= MAX_FAILED_ATTEMPTS;
}

/** Where a student's invite code waits while they sign in (an invite link opened while signed out). */
export const PENDING_INVITE_KEY = "aggie-pending-invite";
