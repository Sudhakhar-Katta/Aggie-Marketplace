/**
 * Central routing policy for the signed-out → onboarding → dashboard journey.
 * Pure and unit-tested; the client gates (home/dashboard/login) apply these after auth loading
 * finishes so there's never a flash of the wrong page, and the table below has no redirect loops.
 *
 * UC Davis Google is the only way in: `member` means this sign-in carries the server's mark
 * (hasUcDavisAccess in access.ts), never anything about an email.
 */

export interface AuthView {
  /** Local preview mode (no Firebase config). */
  demo: boolean;
  /** A Firebase user exists (connected mode only). */
  signedIn: boolean;
  /** Signed in through /api/auth/google (the sign-in carries `ucdavis: true`). */
  member: boolean;
  /** The account has a typed first name. Without one, sign-in asks for it (it can be skipped). */
  named: boolean;
  /** Onboarding finished (completedAt set). */
  completed: boolean;
}

/** sessionStorage key: set once the `/` → `/welcome` resume has fired (or the student chose "Finish later"). */
export const RESUME_SESSION_KEY = "aggie-onboarding-redirected";

/** Step 2 of /welcome: the Google button, then the first name. */
export const NAME_STEP = 2;

/** Control characters (browsers strip tabs and newlines from URLs, so "/\t/evil.com" becomes "//evil.com") and backslashes. */
const UNSAFE_URL_CHARACTERS = /[\u0000-\u001f\u007f\\]/;
const SAME_ORIGIN_PROBE = "https://x.invalid";

/** Only allow internal absolute paths as a post-auth redirect target; never an external/open redirect. */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || UNSAFE_URL_CHARACTERS.test(next)) return fallback;
  // Belt and braces: however a browser would read it, it must stay on this site.
  try { if (new URL(next, SAME_ORIGIN_PROBE).origin !== SAME_ORIGIN_PROBE) return fallback; }
  catch { return fallback; }
  return next;
}

export type HomeResolution =
  | { kind: "landing" }
  | { kind: "redirect"; to: string }
  /** Member who hasn't finished: resume onboarding once per session, otherwise the dashboard. */
  | { kind: "resume-or-dashboard"; step: number };

/** Where a visit to `/` goes. `resumeStep` is the first unfinished onboarding step. */
export function resolveHome(v: AuthView, resumeStep: number): HomeResolution {
  if (v.demo) return v.completed ? { kind: "redirect", to: "/dashboard" } : { kind: "landing" };
  if (!v.signedIn || !v.member) return { kind: "landing" };
  if (!v.completed) return { kind: "resume-or-dashboard", step: resumeStep };
  return { kind: "redirect", to: "/dashboard" };
}

export type PageResolution = { kind: "render" } | { kind: "redirect"; to: string };

/** Where a visit to `/dashboard` goes. */
export function resolveDashboard(v: AuthView): PageResolution {
  if (v.demo) return { kind: "render" };
  if (!v.signedIn || !v.member) return { kind: "redirect", to: "/login?next=/dashboard" };
  return { kind: "render" };
}

/** Sign-in pages are never a destination after signing in, so nothing can bounce between them. */
const AUTH_PAGES = /^\/(login|signup|welcome)(?:[/?#]|$)/;
const afterSignIn = (next: string | null | undefined) => {
  const target = next ? safeNext(next, "") : "";
  return target && !AUTH_PAGES.test(target) ? target : "";
};

/** The name step, keeping a safe `next` for afterwards. */
export function nameStepPath(next?: string | null): string {
  const target = afterSignIn(next);
  return `/welcome?step=${NAME_STEP}${target ? `&next=${encodeURIComponent(target)}` : ""}`;
}

/** Where a visit to `/login` or `/signup` goes (the page renders the Google button when returned "render"). */
export function resolveAuthPage(v: AuthView, next?: string | null): PageResolution {
  if (v.demo) return { kind: "render" };
  // A session without the mark (e.g. an old password sign-in) renders the button too, so it can sign in again (no loop).
  if (!v.signedIn || !v.member) return { kind: "render" };
  // Ask for a first name whenever the account has none, even when the student came from /login.
  if (!v.named) return { kind: "redirect", to: nameStepPath(next) };
  // A sign-in page is never the destination (e.g. /login?next=/login), or the page would send the student to itself.
  return { kind: "redirect", to: afterSignIn(next) || (v.completed ? "/dashboard" : "/welcome") };
}

/** After the name step (saved or skipped): `next`, else the dashboard or the next onboarding step. */
export function resolveAfterName(v: Pick<AuthView, "completed">, next: string | null | undefined, resumeStep: number): string {
  return afterSignIn(next) || (v.completed ? "/dashboard" : `/welcome?step=${resumeStep}`);
}
