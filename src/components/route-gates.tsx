"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { resolveAuthPage, resolveDashboard, resolveHome, safeNext, type AuthView } from "@/lib/routing";
import { firstUnfinishedStep, stepNumber } from "@/lib/onboarding";
import { useMarketplace } from "./marketplace-provider";
import { AuthForm } from "./auth-form";
import { Dashboard } from "./dashboard";
import { Landing } from "./landing";
import { Icon, LoadingState, Shell } from "./ui";

const RESUME_KEY = "aggie-onboarding-redirected";

function useView(): { view: AuthView; loading: boolean; demo: boolean; resumeStep: number } {
  const { demo, user, member, unverified, loading, onboarding } = useMarketplace();
  const view: AuthView = { demo, signedIn: !!user, unverified, member, completed: onboarding?.completedAt != null };
  const resumeStep = onboarding ? firstUnfinishedStep(onboarding, { signedIn: true, member: true }) : stepNumber("intent");
  return { view, loading, demo, resumeStep };
}

/** `/` — landing for visitors, redirect for members; `?q=` forwards to /browse. */
export function HomeGate() {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get("q");
  const { view, loading, resumeStep } = useView();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    if (q !== null) { handled.current = true; router.replace(`/browse?q=${encodeURIComponent(q)}`); return; }
    if (loading) return;
    const res = resolveHome(view, resumeStep);
    if (res.kind === "landing") return;
    handled.current = true;
    if (res.kind === "redirect") { router.replace(res.to); return; }
    if (sessionStorage.getItem(RESUME_KEY)) { router.replace("/dashboard"); return; }
    sessionStorage.setItem(RESUME_KEY, "1");
    router.replace(`/welcome?step=${res.step}`);
  }, [q, loading, view, resumeStep, router]);

  if (q !== null || loading) return <LoadingState label="Loading" />;
  return resolveHome(view, resumeStep).kind === "landing" ? <Landing /> : <LoadingState label="Loading" />;
}

/** `/dashboard` — members only; everyone else goes to login. */
export function DashboardGate() {
  const router = useRouter();
  const { view, loading } = useView();
  const handled = useRef(false);

  useEffect(() => {
    if (loading || handled.current) return;
    const res = resolveDashboard(view);
    if (res.kind === "redirect") { handled.current = true; router.replace(res.to); }
  }, [loading, view, router]);

  if (loading) return <LoadingState label="Loading your dashboard" />;
  return resolveDashboard(view).kind === "render" ? <Dashboard /> : <LoadingState label="Loading your dashboard" />;
}

function PreviewNote() {
  return <p className="info-note">Student sign-in is unavailable in this preview. Explore with sample furniture, or set up Firebase to sign in for real.</p>;
}

/** `/login` — real sign-in; members are sent on to `next`/dashboard. */
export function LoginGate() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const { view, loading, demo } = useView();
  const handled = useRef(false);

  useEffect(() => {
    if (loading || handled.current) return;
    const res = resolveAuthPage(view, next);
    if (res.kind === "redirect") { handled.current = true; router.replace(res.to); }
  }, [loading, view, next, router]);

  if (loading) return <LoadingState label="Loading" />;
  if (resolveAuthPage(view, next).kind !== "render") return <LoadingState label="Loading" />;

  return <Shell><div className="page-container narrow-page"><header className="page-heading"><span className="eyebrow">WELCOME BACK</span><h1>Sign in</h1><p>Use your UC Davis email and password.</p></header><section className="profile-panel">
    <AuthForm
      initialMode="signin"
      disabled={demo}
      note={demo ? <PreviewNote /> : undefined}
      disabledAction={<Link href="/browse" className="button primary">Continue in preview<Icon name="arrow" size={18} /></Link>}
      showForgot
      actionsClassName="form-actions"
      // An unverified account (every new one) is sent to the inbox step by the redirect effect above.
      onSignedIn={user => { if (user.emailVerified) window.location.assign(safeNext(next, "/dashboard")); }}
    />
    <p className="field-help" style={{ marginTop: 16 }}>New to Aggie Furniture Plus? <Link className="text-link" href="/welcome">Get started<Icon name="arrow" size={14} /></Link></p>
  </section></div></Shell>;
}

/** `/signup` — account creation lives in onboarding; send everyone to /welcome (or on for signed-in members). */
export function SignupGate() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const { view, loading } = useView();

  useEffect(() => {
    if (loading) return;
    if (view.demo || !view.signedIn) { router.replace("/welcome"); return; }
    const res = resolveAuthPage(view, next);
    router.replace(res.kind === "redirect" ? res.to : "/welcome");
  }, [loading, view, next, router]);

  return <LoadingState label="Loading" />;
}
