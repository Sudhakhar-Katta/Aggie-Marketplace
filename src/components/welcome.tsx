"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { User } from "firebase/auth";
import { areas, conditions, defaultShoppingFilters, matchesShoppingFilters, type Listing } from "@/lib/domain";
import { comparisonConstraints, noConstraints } from "@/lib/preferences";
import { budgetOptions, moveTimingLabels, moveTimings, onboardingCategories, STEP_COUNT, stepNumber, type Intent, type MoveTiming, type Onboarding } from "@/lib/onboarding";
import { safeNext } from "@/lib/routing";
import { useMarketplace } from "./marketplace-provider";
import { AuthForm } from "./auth-form";
import { CheckInbox } from "./check-inbox";
import { FurnitureGrid, Icon, LoadingState } from "./ui";
import { PreferenceDiscovery } from "./preference-discovery";

const GUIDELINES = [
  "Share a general pickup area, never your exact address.",
  "Meet in a public place where practical, and bring a friend for pickup.",
  "Pickup only — there's no shipping or delivery on Aggie Furniture Plus.",
  "Inspect the furniture and agree on payment before you hand anything over.",
  "Report or block anything that feels off.",
];

// Module-scoped so a parent re-render (e.g. a form error) never remounts the step and clears inputs.
function OnboardingShell({ step, edit, children }: { step: number; edit: boolean; children: React.ReactNode }) {
  return (
    <div className="onboarding">
      <div className="onboarding-bar">
        <Link href="/" className="brand"><span className="brand-mark"><Icon name="sofa" size={22} /></span>Aggie Furniture Plus</Link>
        <Link href="/" className="onboarding-finish">Finish later</Link>
      </div>
      <div className="onboarding-progress">
        <p>{edit ? "EDITING YOUR SETUP" : `STEP ${step} OF ${STEP_COUNT}`}</p>
        {!edit && <div className="onboarding-track" aria-hidden="true"><span style={{ width: `${(step / STEP_COUNT) * 100}%` }} /></div>}
      </div>
      <section className="onboarding-step">{children}</section>
    </div>
  );
}

export function WelcomeFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { demo, user, member, unverified, loading, onboarding, saveOnboarding, listings, blocked, notify, logOut } = useMarketplace();

  // 1 Welcome · 2 Create account · 3 Check your inbox · 4 What brings you here · 5 Your setup · 6 Guidelines. Edit mode = steps 4–5.
  const VERIFY = stepNumber("verify"), INTENT = stepNumber("intent"), SETUP = stepNumber("setup"), GUIDELINES_STEP = stepNumber("guidelines");
  const edit = searchParams.get("edit") === "1";
  const next = searchParams.get("next");
  const rawStep = Number(searchParams.get("step"));
  const step = edit ? Math.min(SETUP, Math.max(INTENT, rawStep || INTENT)) : Math.min(STEP_COUNT, Math.max(1, rawStep || 1));

  const headingRef = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const buildHref = (n: number) => `/welcome?step=${n}${edit ? "&edit=1" : ""}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  const goStep = (n: number, replace = false) => (replace ? router.replace(buildHref(n)) : router.push(buildHref(n)));
  const withSkip = (id: string) => [...new Set([...(onboarding?.skippedSteps ?? []), id])];

  // Move focus to the step heading whenever the step changes.
  useEffect(() => { headingRef.current?.focus(); setError(""); }, [step]);

  // Never trap a signed-out visitor on a post-account step. An unverified account stays on the inbox step,
  // a member skips the account and inbox steps (a finished one goes to `next` or the dashboard), and preview has
  // no email to check.
  useEffect(() => {
    if (demo) { if (step === VERIFY) router.replace(buildHref(INTENT)); return; }
    if (loading) return; // the inbox step reloads the page, so wait for the account and its saved setup
    if (edit && !member) { router.replace("/profile"); return; }
    if (!edit && unverified && step !== VERIFY) { router.replace(buildHref(VERIFY)); return; }
    if (!edit && step > 2 && !member && !unverified) router.replace(user ? buildHref(2) : buildHref(1));
    if (!edit && (step === 2 || step === VERIFY) && member) router.replace(onboarding?.completedAt != null ? safeNext(next) : buildHref(INTENT));
  }, [demo, loading, edit, step, user, member, unverified]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = (n: number, label = "Back") => (
    <button type="button" className="button" onClick={() => goStep(n)}>{label}</button>
  );

  // Step 1 — Welcome (signed-out)
  if (step === 1) {
    return (
      <OnboardingShell step={step} edit={edit}>
        <h1 ref={headingRef} tabIndex={-1}>Furniture, from one Aggie to the next.</h1>
        <p>Set up your account and tell us what you&rsquo;re after. It takes about a minute.</p>
        <div className="onboarding-photo"><Image src="/images/hero.png" alt="" fill sizes="(max-width: 767px) 100vw, 720px" style={{ objectFit: "cover" }} priority /></div>
        <ul className="onboarding-values">
          <li><Icon name="shield" size={20} /><span><strong>UC Davis emails only</strong><span>Everyone verifies their @ucdavis.edu address.</span></span></li>
          <li><Icon name="pin" size={20} /><span><strong>Pickup around Davis</strong><span>Meet nearby — no shipping, no couriers.</span></span></li>
          <li><Icon name="sparkles" size={20} /><span><strong>Discover learns your taste</strong><span>Compare a few pieces and your picks get better.</span></span></li>
        </ul>
        <div className="onboarding-actions">
          <button type="button" className="button primary" onClick={() => goStep(2)}>Create account<Icon name="arrow" size={18} /></button>
          <button type="button" className="button" onClick={() => goStep(2)}>I already have an account</button>
        </div>
      </OnboardingShell>
    );
  }

  // Step 2 — Create account / sign in
  if (step === 2) {
    return <OnboardingShell step={step} edit={edit}><AuthStep demo={demo} onSignedUp={() => goStep(VERIFY, true)} onSignedIn={account => { if (!account.emailVerified) goStep(VERIFY, true); /* members: the effect above decides */ }} onPreviewContinue={() => goStep(INTENT)} back={back(1)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 3 — Check your inbox
  if (step === VERIFY) {
    return <OnboardingShell step={step} edit={edit}>{user && unverified ? <>
      <h1 ref={headingRef} tabIndex={-1}>Verify your email</h1>
      <CheckInbox key={user.uid} user={user} next={buildHref(VERIFY)} actionsClassName="onboarding-actions" />
      <button type="button" className="text-button" onClick={() => logOut().catch(e => notify((e as Error).message))}>Wrong email? Start over</button>
    </> : <LoadingState label="Loading" count={2} />}</OnboardingShell>;
  }

  // Step 4 — What brings you here?
  if (step === INTENT) {
    return <OnboardingShell step={step} edit={edit}><IntentStep onboarding={onboarding} busy={busy} setBusy={setBusy} setError={setError}
      onContinue={async (intent, moveTiming) => { setBusy(true); try { const partial: Partial<Onboarding> = { intent }; if (moveTiming) partial.moveTiming = moveTiming; await saveOnboarding(partial); edit ? router.push("/profile") : goStep(SETUP); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
      onSkip={async () => { setBusy(true); try { await saveOnboarding({ skippedSteps: withSkip("intent") }); edit ? router.push("/profile") : goStep(SETUP); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
      error={error} back={edit ? <Link href="/profile" className="button">Back</Link> : back(2)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 5 — Your setup
  if (step === SETUP) {
    return <OnboardingShell step={step} edit={edit}><SetupStep onboarding={onboarding} busy={busy} setError={setError} error={error}
      onContinue={async setup => { setBusy(true); try { await saveOnboarding(setup); edit ? router.push("/profile") : goStep(GUIDELINES_STEP); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
      onSkip={async () => { setBusy(true); try { await saveOnboarding({ skippedSteps: withSkip("setup") }); edit ? router.push("/profile") : goStep(GUIDELINES_STEP); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
      back={back(INTENT)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 6 — Community guidelines + finish
  return <OnboardingShell step={step} edit={edit}><GuidelinesStep onboarding={onboarding} listings={listings} blocked={blocked} busy={busy} error={error} setError={setError}
    onFinish={async () => { setBusy(true); try { const now = Date.now(); await saveOnboarding({ guidelinesAcceptedAt: now, completedAt: now }); notify("You're all set. Welcome to Aggie Furniture Plus."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
    back={back(SETUP)} headingRef={headingRef} /></OnboardingShell>;
}

function AuthStep({ demo, onSignedUp, onSignedIn, onPreviewContinue, back, headingRef }: {
  demo: boolean; onSignedUp: (user: User) => void; onSignedIn: (user: User) => void; onPreviewContinue: () => void; back: React.ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>Create your account</h1>
      <AuthForm
        initialMode="signup"
        disabled={demo}
        note={demo ? <p className="onboarding-note">Student sign-in is unavailable in this preview. The form is shown here, but you can&rsquo;t create a real account — continue to walk through setup with sample furniture.</p> : undefined}
        leading={back}
        disabledAction={<button type="button" className="button primary" onClick={onPreviewContinue}>Continue in preview<Icon name="arrow" size={18} /></button>}
        onSignedUp={onSignedUp}
        onSignedIn={onSignedIn}
      />
    </>
  );
}

function IntentStep({ onboarding, busy, setBusy, setError, error, onContinue, onSkip, back, headingRef }: {
  onboarding: Onboarding | null; busy: boolean; setBusy: (v: boolean) => void; setError: (v: string) => void; error: string;
  onContinue: (intent: Intent, moveTiming?: MoveTiming) => void; onSkip: () => void; back: React.ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  const [intent, setIntent] = useState<Intent>(onboarding?.intent ?? "both");
  const [moveTiming, setMoveTiming] = useState<MoveTiming | undefined>(onboarding?.moveTiming);
  // Reflect a saved choice once the profile loads (preview restore / member snapshot arrive after mount).
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || !onboarding) return;
    synced.current = true;
    setIntent(onboarding.intent);
    setMoveTiming(onboarding.moveTiming);
  }, [onboarding]);
  void busy; void setBusy;
  const options: { value: Intent; label: string; hint: string }[] = [
    { value: "buy", label: "Find furniture", hint: "I'm looking for pieces to buy." },
    { value: "sell", label: "Pass furniture on", hint: "I have things to list." },
    { value: "both", label: "A bit of both", hint: "Buying and selling." },
  ];
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>What brings you here?</h1>
      <p>This helps us point you the right way. You can change it anytime.</p>
      <div className="option-grid" role="group" aria-label="What brings you here?">
        {options.map(o => <button key={o.value} type="button" className="option-card" aria-pressed={intent === o.value} onClick={() => setIntent(o.value)}>{o.label}<small>{o.hint}</small></button>)}
      </div>
      <fieldset className="onboarding-fieldset" style={{ marginTop: 16 }}>
        <legend>When do you move? <span style={{ fontWeight: 400, color: "var(--muted)" }}>(optional)</span></legend>
        <div className="chip-wrap">
          {moveTimings.map(t => <button key={t} type="button" className={`chip ${moveTiming === t ? "selected" : ""}`} aria-pressed={moveTiming === t} onClick={() => setMoveTiming(current => current === t ? undefined : t)}>{moveTimingLabels[t]}</button>)}
        </div>
      </fieldset>
      {error && <div role="alert" className="inline-error">{error}</div>}
      <div className="onboarding-actions">{back}<button type="button" className="button" disabled={busy} onClick={onSkip}>Skip</button><button type="button" className="button primary" disabled={busy} onClick={() => onContinue(intent, moveTiming)}>Continue<Icon name="arrow" size={18} /></button></div>
    </>
  );
}

interface SetupDraft { categories: string[]; maxPrice: number | null; area: string; minCondition: string }

function SetupStep({ onboarding, busy, error, setError, onContinue, onSkip, back, headingRef }: {
  onboarding: Onboarding | null; busy: boolean; error: string; setError: (v: string) => void;
  onContinue: (setup: SetupDraft) => void; onSkip: () => void; back: React.ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  void setError;
  const [setup, setSetup] = useState<SetupDraft>({ categories: onboarding?.categories ?? [], maxPrice: onboarding?.maxPrice ?? null, area: onboarding?.area ?? "", minCondition: onboarding?.minCondition ?? "" });
  // Reflect a saved setup once it loads (e.g. edit mode or a member's snapshot).
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || !onboarding) return;
    synced.current = true;
    setSetup({ categories: onboarding.categories, maxPrice: onboarding.maxPrice, area: onboarding.area, minCondition: onboarding.minCondition });
  }, [onboarding]);

  const toggleCategory = (c: string) => setSetup(s => ({ ...s, categories: s.categories.includes(c) ? s.categories.filter(x => x !== c) : s.categories.length < 5 ? [...s.categories, c] : s.categories }));
  // "Clear filters" in the Compare empty state widens only the teach block, never the saved setup.
  const [teachAll, setTeachAll] = useState(false);
  const teachConstraints = useMemo(() => teachAll ? noConstraints : comparisonConstraints({ ...defaultShoppingFilters, maxPrice: setup.maxPrice, condition: setup.minCondition, area: setup.area }), [teachAll, setup.maxPrice, setup.minCondition, setup.area]);

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>Your setup</h1>
      <p>All optional — it just tailors your browsing. Skip anything you&rsquo;re unsure about.</p>

      <fieldset className="onboarding-fieldset">
        <legend>Categories you need</legend>
        <div className="chip-wrap">{onboardingCategories.map(c => <button key={c} type="button" className={`chip ${setup.categories.includes(c) ? "selected" : ""}`} aria-pressed={setup.categories.includes(c)} onClick={() => toggleCategory(c)}>{c}</button>)}</div>
      </fieldset>

      <fieldset className="onboarding-fieldset">
        <legend>Budget</legend>
        <div className="chip-wrap">{budgetOptions.map(b => <button key={b.label} type="button" className={`chip ${setup.maxPrice === b.value ? "selected" : ""}`} aria-pressed={setup.maxPrice === b.value} onClick={() => setSetup(s => ({ ...s, maxPrice: b.value }))}>{b.label}</button>)}</div>
      </fieldset>

      <label className="form-field">Pickup area<select value={setup.area} onChange={e => setSetup(s => ({ ...s, area: e.target.value }))}><option value="">Anywhere in Davis</option>{areas.map(a => <option key={a} value={a}>{a}</option>)}</select></label>

      <fieldset className="onboarding-fieldset" style={{ marginTop: 24 }}>
        <legend>Lowest condition you&rsquo;d accept</legend>
        <div className="chip-wrap"><button type="button" className={`chip ${setup.minCondition === "" ? "selected" : ""}`} aria-pressed={setup.minCondition === ""} onClick={() => setSetup(s => ({ ...s, minCondition: "" }))}>Any</button>{conditions.map(c => <button key={c} type="button" className={`chip ${setup.minCondition === c ? "selected" : ""}`} aria-pressed={setup.minCondition === c} onClick={() => setSetup(s => ({ ...s, minCondition: c }))}>{c}</button>)}</div>
      </fieldset>

      <div className="onboarding-teach">
        <h2>Teach Discover your taste</h2>
        <p>Compare a few pairs (about three) and your picks get sharper. Totally optional.</p>
        <PreferenceDiscovery key={JSON.stringify(teachConstraints)} filters={teachConstraints} onClearFilters={() => setTeachAll(true)} />
      </div>

      {error && <div role="alert" className="inline-error">{error}</div>}
      <div className="onboarding-actions">{back}<button type="button" className="button" disabled={busy} onClick={onSkip}>Skip for now</button><button type="button" className="button primary" disabled={busy} onClick={() => onContinue(setup)}>Continue<Icon name="arrow" size={18} /></button></div>
    </>
  );
}

function GuidelinesStep({ onboarding, listings, blocked, busy, error, setError, onFinish, back, headingRef }: {
  onboarding: Onboarding | null; listings: Listing[]; blocked: string[]; busy: boolean; error: string; setError: (v: string) => void;
  onFinish: () => void; back: React.ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  void setError;
  const [agreed, setAgreed] = useState(false);
  const done = onboarding?.completedAt != null;
  const intent = onboarding?.intent ?? "both";

  const picks = useMemo(() => {
    const available = listings.filter(l => !blocked.includes(l.ownerId));
    const base = { category: "All furniture", maxPrice: onboarding?.maxPrice ?? null, condition: onboarding?.minCondition ?? "", area: onboarding?.area ?? "" };
    const groups = (onboarding?.categories.length ? onboarding.categories : ["All furniture"]).map(category => ({
      category,
      items: available.filter(l => matchesShoppingFilters(l, { ...base, category })).slice(0, 4),
    })).filter(group => group.items.length > 0);
    return groups;
  }, [listings, blocked, onboarding]);

  if (done) {
    const showBuy = intent === "buy" || intent === "both";
    const showSell = intent === "sell" || intent === "both";
    return (
      <>
        <h1 ref={headingRef} tabIndex={-1}>You&rsquo;re all set.</h1>
        <p>Welcome to Aggie Furniture Plus. Here&rsquo;s a good place to start.</p>
        {showBuy && <div className="onboarding-picks">
          <h2>Your picks</h2>
          {picks.length ? picks.map(group => <div key={group.category} className="onboarding-pick-group">{group.category !== "All furniture" && <h3>{group.category}</h3>}<FurnitureGrid listings={group.items} /></div>) : <p className="onboarding-note">No matches for your setup yet — browse everything to get started.</p>}
          <div className="onboarding-actions" style={{ position: "static", border: 0, padding: 0 }}><Link href="/discover" className="button primary">Teach Discover your taste<Icon name="arrow" size={18} /></Link></div>
        </div>}
        {showSell && <div className="onboarding-picks" style={{ marginTop: 24 }}>
          <h2>List your first item</h2>
          <p>Pass a piece on to the next Aggie — it takes a couple of minutes.</p>
          <div className="onboarding-actions" style={{ position: "static", border: 0, padding: 0 }}><Link href="/sell" className="button primary">List an item<Icon name="plus" size={18} /></Link></div>
        </div>}
        {!showBuy && !showSell ? null : <p style={{ marginTop: 24 }}><Link href="/browse" className="text-link">Go to Browse<Icon name="arrow" size={16} /></Link></p>}
      </>
    );
  }

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>A few community guidelines</h1>
      <p>A UC Davis email keeps this a student community. It doesn&rsquo;t guarantee anyone&rsquo;s safety — these keep pickups smooth.</p>
      <ul className="safety-list" style={{ marginTop: 16 }}>{GUIDELINES.map(g => <li key={g}>{g}</li>)}</ul>
      <label className="onboarding-agree"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />I understand and agree to these community guidelines.</label>
      {error && <div role="alert" className="inline-error">{error}</div>}
      <div className="onboarding-actions">{back}<button type="button" className="button primary" disabled={busy || !agreed} onClick={onFinish}>Finish<Icon name="check" size={18} /></button></div>
    </>
  );
}
