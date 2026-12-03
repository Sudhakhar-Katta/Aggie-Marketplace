"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { resolveAuthPage, resolveDashboard, resolveHome, type AuthView } from "@/lib/routing";
import { defaultOnboarding, firstUnfinishedStep } from "@/lib/onboarding";
import { useMarketplace } from "./marketplace-provider";
import { GoogleSignIn } from "./google-sign-in";
import { Dashboard } from "./dashboard";
import { Landing } from "./landing";
import { Icon, LoadingState, PendingView, Shell } from "./ui";
import { useUrlParams } from "./url-params";

const RESUME_KEY = "aggie-onboarding-redirected";

function useView(): { view: AuthView; loading: boolean; demo: boolean; resumeStep: number } {
  const { demo, user, member, displayName, loading, onboarding } = useMarketplace();
  const named = demo || displayName.length > 0;
  const view: AuthView = { demo, signedIn: !!user, member, named, completed: onboarding?.completedAt != null };
  const resumeStep = firstUnfinishedStep(onboarding ?? defaultOnboarding, { signedIn: true, member: true, named });
  return { view, loading, demo, resumeStep };
}

/** Header, footer and a loading state: what a gate shows while it works out where to send someone. */
function GateLoading({ label = "Loading" }: { label?: string }) {
  return <Shell><div className="page-container"><LoadingState label={label} /></div></Shell>;
}

/** `/` — landing for visitors, redirect for members; `?q=` forwards to /browse. */
export function HomeGate() {
  const router = useRouter();
  const { params, reader } = useUrlParams();
  const q = params?.get("q") ?? null;
  const { view, loading, resumeStep } = useView();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current || !params) return;
    if (q !== null) { handled.current = true; router.replace(`/browse?q=${encodeURIComponent(q)}`); return; }
    if (loading) return;
    const res = resolveHome(view, resumeStep);
    if (res.kind === "landing") return;
    handled.current = true;
    if (res.kind === "redirect") { router.replace(res.to); return; }
    if (sessionStorage.getItem(RESUME_KEY)) { router.replace("/dashboard"); return; }
    sessionStorage.setItem(RESUME_KEY, "1");
    router.replace(`/welcome?step=${res.step}`);
  }, [params, q, loading, view, resumeStep, router]);

  // The landing page is the first HTML, and it stays up while sign-in state loads: most visits to `/` are signed
  // out, and they shouldn't see it swapped for a loading state and then drawn again. A member doesn't see it: the
  // first-paint hint (src/lib/first-paint.ts) hides it until Firebase answers, and `view.member` takes it down then.
  const landing = q === null && !view.member && (loading || resolveHome(view, resumeStep).kind === "landing");
  return <>{reader}{landing ? <Landing /> : <GateLoading />}</>;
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

  if (loading) return <GateLoading label="Loading your dashboard" />;
  return resolveDashboard(view).kind === "render" ? <Dashboard /> : <GateLoading label="Loading your dashboard" />;
}

function PreviewNote() {
  return <p className="info-note">Student sign-in is unavailable in this preview. Explore with sample furniture, or set up Firebase to sign in for real.</p>;
}

/** `/login` — real sign-in; members are sent on to `next`/dashboard. */
export function LoginGate() {
  const router = useRouter();
  const { params, reader } = useUrlParams();
  const next = params?.get("next") ?? null;
  const { view, loading, demo } = useView();
  const handled = useRef(false);

  useEffect(() => {
    if (!params || loading || handled.current) return;
    const res = resolveAuthPage(view, next);
    if (res.kind === "redirect") { handled.current = true; router.replace(res.to); }
  }, [params, loading, view, next, router]);

  // Only a member is sent on from here, and `next` only says where to, so the form waits for neither the URL nor
  // Firebase: it is the first HTML and stays up while sign-in state loads. The first-paint hint hides it from a member.
  if (view.member) return <>{reader}<GateLoading /></>;

  // After Google sign-in the provider sees the new member, and the effect above sends them on (to the name box if they have no name).
  // Desktop: the form on the left, a photo with the three trust facts on the right. Phones show the form only.
  return <>{reader}<Shell><div className="page-container auth-page auth-split"><div className="auth-main"><header className="page-heading"><h1>Sign in</h1><p>Use your UC Davis Google account. There&rsquo;s no separate password for this site.</p></header><section className="profile-panel">
    {demo && <PreviewNote />}
    <GoogleSignIn
      disabled={demo}
      disabledAction={<Link href="/browse" className="button primary">Continue in preview<Icon name="arrow" size={18} /></Link>}
      actionsClassName="form-actions"
    />
    <p className="field-help login-new">New to Aggie Furniture Plus? <Link className="text-link" href="/welcome">Get started<Icon name="arrow" size={14} /></Link></p>
  </section></div>
    <aside className="auth-aside" aria-label="Why sign in with UC Davis Google">
      <img src="/images/tiles/sign-in.webp" alt="" width={720} height={900} />
      <ul>{authFacts.map(fact => <li key={fact.copy}><Icon name={fact.icon} size={20} />{fact.copy}</li>)}</ul>
    </aside></div><PendingView /></Shell></>;
}

const authFacts = [
  { icon: "shield", copy: "UC Davis Google accounts only." },
  { icon: "pin", copy: "Pickup only, around Davis. No shipping." },
  { icon: "close", copy: "Report and block anything that feels off." },
] as const;

/** `/signup` — account creation lives in onboarding; send everyone to /welcome (or on for signed-in members). */
export function SignupGate() {
  const router = useRouter();
  const { params, reader } = useUrlParams();
  const next = params?.get("next") ?? null;
  const { view, loading } = useView();

  useEffect(() => {
    if (!params || loading) return;
    if (view.demo || !view.signedIn) { router.replace("/welcome"); return; }
    const res = resolveAuthPage(view, next);
    router.replace(res.kind === "redirect" ? res.to : "/welcome");
  }, [params, loading, view, next, router]);

  return <>{reader}<GateLoading /></>;
}
