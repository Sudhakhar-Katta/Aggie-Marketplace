import { stepNumber } from "./onboarding.ts";

/**
 * Central routing policy for the signed-out → onboarding → dashboard journey.
 * Pure and unit-tested; the client gates (home/dashboard/login) apply these after auth loading
 * finishes so there's never a flash of the wrong page, and the table below has no redirect loops.
 *
 * A member has verified their UC Davis email. Until then, the pages below send them to VERIFY_PATH.
 */

/** The "check your inbox" step. */
export const VERIFY_PATH = `/welcome?step=${stepNumber("verify")}`;
/** VERIFY_PATH, keeping the page a finished account should go to once it's verified. */
export function verifyPath(next: string | null | undefined): string {
  const to = safeNext(next, "");
  return to ? `${VERIFY_PATH}&next=${encodeURIComponent(to)}` : VERIFY_PATH;
}

export interface AuthView {
  /** Local preview mode (no Firebase config). */
  demo: boolean;
  /** A Firebase user exists (connected mode only). */
  signedIn: boolean;
  /** Signed in with a UC Davis (@ucdavis.edu) email that isn't verified yet. */
  unverified: boolean;
  /** Signed in with a verified UC Davis email. */
  member: boolean;
  /** Onboarding finished (completedAt set). */
  completed: boolean;
}

/** Only allow internal absolute paths as a post-auth redirect target; never an external/open redirect. */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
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
  if (v.unverified) return { kind: "redirect", to: VERIFY_PATH };
  if (!v.signedIn || !v.member) return { kind: "redirect", to: "/login?next=/dashboard" };
  return { kind: "render" };
}

/** Where a visit to `/login` or `/signup` goes (the page renders a sign-in form when returned "render"). */
export function resolveAuthPage(v: AuthView, next?: string | null): PageResolution {
  if (v.demo) return { kind: "render" };
  if (v.unverified) return { kind: "redirect", to: verifyPath(next) };
  // A non-UC Davis account renders the form too, so it can sign in with the right email (no loop).
  if (!v.signedIn || !v.member) return { kind: "render" };
  return { kind: "redirect", to: safeNext(next, v.completed ? "/dashboard" : "/welcome") };
}
