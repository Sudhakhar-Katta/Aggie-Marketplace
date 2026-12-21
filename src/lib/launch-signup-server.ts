// /api/launch-signup: saves a UC Davis email to be told when the site opens. Server only, no sign-in needed.
// Logs a fixed reason, never the email or the network address. A repeat signup gets the same "saved" answer,
// so the form can't be used to check whether someone signed up.
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { isUcDavisEmail, nextWindow, normalizeEmail, overLimit, signupMessages, type SignupResult } from "./launch-signup.ts";

const MAX_BODY_BYTES = 1024;
const noStore = { "Cache-Control": "private, no-store" };

export interface LaunchSignupStore {
  /** Counts this request against the network's hourly window and returns the new count. */
  countRequest(networkKey: string, now: number): Promise<{ count: number; windowStart: number }>;
  /** Saves the email once. A second save of the same email changes nothing. */
  save(email: string, now: number): Promise<void>;
}

export interface LaunchSignupDeps {
  store: LaunchSignupStore | null;
  now(): number;
  log?(line: string): void;
}

export const hashKey = (value: string) => createHash("sha256").update(value).digest("hex");

/** The caller's network, from the first X-Forwarded-For hop (App Hosting sets it), hashed before it's stored. */
export function networkKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return hashKey(forwarded || "unknown");
}

export async function handleLaunchSignup(request: Request, deps: LaunchSignupDeps): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  const reply = (result: SignupResult, status: number) => {
    if (result !== "saved") log(`launch-signup: refused (${result})`);
    return Response.json({ result, message: signupMessages[result] }, { status, headers: noStore });
  };
  if (request.method !== "POST") return reply("invalid", 405);

  let body: Record<string, unknown> | null = null;
  if (Number(request.headers.get("content-length")) <= MAX_BODY_BYTES) {
    try {
      const text = await request.text();
      const parsed = text.length <= MAX_BODY_BYTES ? JSON.parse(text) : null;
      body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch { body = null; }
  }
  if (!body) return reply("invalid", 400);
  // A hidden field people never see. Bots that fill every box get "saved" and nothing is stored.
  if (typeof body.website === "string" && body.website !== "") return reply("saved", 200);

  if (!deps.store) return reply("unavailable", 503);
  const now = deps.now();
  try {
    const window = await deps.store.countRequest(networkKey(request), now);
    if (overLimit(window, now)) return reply("limited", 429);
    const email = normalizeEmail(body.email);
    if (!isUcDavisEmail(email)) return reply("invalid", 400);
    await deps.store.save(email, now);
    return reply("saved", 200);
  } catch {
    return reply("unavailable", 503);
  }
}

/** launchSignups/{sha256(email)} = { email, createdAt }; launchSignupLimits/{sha256(network)}. Admin SDK only. */
export function firestoreLaunchSignupStore(db: Firestore): LaunchSignupStore {
  const signups = db.collection("launchSignups");
  const limits = db.collection("launchSignupLimits");
  return {
    countRequest: (key, now) => db.runTransaction(async tx => {
      const ref = limits.doc(key);
      const snap = await tx.get(ref);
      const data = snap.data();
      const previous = data && typeof data.count === "number" && typeof data.windowStart === "number"
        ? { count: data.count, windowStart: data.windowStart } : null;
      const next = nextWindow(previous, now);
      tx.set(ref, next);
      return next;
    }),
    save: async (email, now) => {
      try { await signups.doc(hashKey(email)).create({ email, createdAt: now }); } catch (error) {
        // 6 = ALREADY_EXISTS: they signed up before, which is fine.
        if ((error as { code?: number }).code !== 6) throw error;
      }
    },
  };
}
