"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { areas, conditions, defaultShoppingFilters, matchesShoppingFilters, type Listing } from "@/lib/domain";
import { comparisonConstraints, noConstraints } from "@/lib/preferences";
import { budgetOptions, defaultOnboarding, firstUnfinishedStep, moveTimingLabels, moveTimings, onboardingCategories, STEP_COUNT, stepNumber, type Intent, type MoveTiming, type Onboarding } from "@/lib/onboarding";
import { resolveAfterName } from "@/lib/routing";
import { DEFAULT_NAME, useMarketplace } from "./marketplace-provider";
import { GoogleSignIn } from "./google-sign-in";
import { FurnitureGrid, Icon } from "./ui";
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
  const { demo, user, member, displayName, loading, onboarding, saveOnboarding, listings, blocked, notify } = useMarketplace();

  // 1 Welcome · 2 UC Davis Google, then first name · 3 What brings you here · 4 Your setup · 5 Guidelines. Edit mode = steps 3–4.
  const INTENT = stepNumber("intent"), SETUP = stepNumber("setup"), GUIDELINES_STEP = stepNumber("guidelines");
  const edit = searchParams.get("edit") === "1";
  const next = searchParams.get("next");
  const rawStep = Number(searchParams.get("step"));
  const step = edit ? Math.min(SETUP, Math.max(INTENT, rawStep || INTENT)) : Math.min(STEP_COUNT, Math.max(1, rawStep || 1));
  const named = displayName.length > 0;
  // Where the name box leads (saved or skipped): `next`, else the dashboard or the first unfinished later step.
  const afterName = resolveAfterName({ completed: onboarding?.completedAt != null }, next,
    Math.max(INTENT, firstUnfinishedStep(onboarding ?? defaultOnboarding, { signedIn: true, member: true })));

  const headingRef = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const buildHref = (n: number) => `/welcome?step=${n}${edit ? "&edit=1" : ""}`;
  const goStep = (n: number, replace = false) => (replace ? router.replace(buildHref(n)) : router.push(buildHref(n)));
  const withSkip = (id: string) => [...new Set([...(onboarding?.skippedSteps ?? []), id])];

  // Move focus to the step heading whenever the step changes.
  useEffect(() => { headingRef.current?.focus(); setError(""); }, [step]);

  // Never trap a signed-out visitor on a post-account step; a named member skips the account step.
  // Waits for `loading`: sign-in state (and the saved setup) arrive after mount.
  useEffect(() => {
    if (demo || loading) return;
    if (edit && !member) { router.replace("/profile"); return; }
    if (!edit && step > 2 && !member) router.replace(user ? buildHref(2) : buildHref(1));
    if (!edit && step === 2 && member && named) router.replace(afterName);
  }, [demo, loading, edit, step, user, member, named, afterName]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = (n: number, label = "Back") => (
    <button type="button" className="button" onClick={() => goStep(n)}>{label}</button>
  );

  // Step 1 — Welcome (signed-out)
  if (step === 1) {
    return (
      <OnboardingShell step={step} edit={edit}>
        <h1 ref={headingRef} tabIndex={-1}>Furniture, from one Aggie to the next.</h1>
        <p>Sign in with your UC Davis Google account and tell us what you&rsquo;re after. It takes about a minute.</p>
        <div className="onboarding-photo"><Image src="/images/hero.png" alt="" fill sizes="(max-width: 767px) 100vw, 720px" style={{ objectFit: "cover" }} priority /></div>
        <ul className="onboarding-values">
          <li><Icon name="shield" size={20} /><span><strong>UC Davis Google only</strong><span>Everyone signs in with their UC Davis Google account. No new password to remember.</span></span></li>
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

  // Step 2 — UC Davis Google sign-in, then the first name (asked whenever the account has none, even from /login).
  if (step === 2) {
    // While loading, or while a named member is being sent on, show a status instead of the button.
    if (!demo && (loading || (member && named))) return <OnboardingShell step={step} edit={edit}><h1 ref={headingRef} tabIndex={-1}>Sign in with UC Davis Google</h1><p role="status">Loading…</p></OnboardingShell>;
    if (!demo && member && !named) {
      return <OnboardingShell step={step} edit={edit}><NameStep headingRef={headingRef} onDone={() => router.replace(afterName)} /></OnboardingShell>;
    }
    return <OnboardingShell step={step} edit={edit}><SignInStep demo={demo} oldSession={!!user && !member} onPreviewContinue={() => goStep(INTENT)} back={back(1)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 3 — What brings you here?
  if (step === INTENT) {
    return <OnboardingShell step={step} edit={edit}><IntentStep onboarding={onboarding} busy={busy} setBusy={setBusy} setError={setError}
      onContinue={async (intent, moveTiming) => { setBusy(true); try { const partial: Partial<Onboarding> = { intent }; if (moveTiming) partial.moveTiming = moveTiming; await saveOnboarding(partial); edit ? router.push("/profile") : goStep(SETUP); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
      onSkip={async () => { setBusy(true); try { await saveOnboarding({ skippedSteps: withSkip("intent") }); edit ? router.push("/profile") : goStep(SETUP); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
      error={error} back={edit ? <Link href="/profile" className="button">Back</Link> : back(2)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 4 — Your setup
  if (step === SETUP) {
    return <OnboardingShell step={step} edit={edit}><SetupStep onboarding={onboarding} busy={busy} setError={setError} error={error}
      onContinue={async setup => { setBusy(true); try { await saveOnboarding(setup); edit ? router.push("/profile") : goStep(GUIDELINES_STEP); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
      onSkip={async () => { setBusy(true); try { await saveOnboarding({ skippedSteps: withSkip("setup") }); edit ? router.push("/profile") : goStep(GUIDELINES_STEP); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
      back={back(INTENT)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 5 — Community guidelines + finish
  return <OnboardingShell step={step} edit={edit}><GuidelinesStep onboarding={onboarding} listings={listings} blocked={blocked} busy={busy} error={error} setError={setError}
    onFinish={async () => { setBusy(true); try { const now = Date.now(); await saveOnboarding({ guidelinesAcceptedAt: now, completedAt: now }); notify("You're all set. Welcome to Aggie Furniture Plus."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}
    back={back(SETUP)} headingRef={headingRef} /></OnboardingShell>;
}

function SignInStep({ demo, oldSession, onPreviewContinue, back, headingRef }: {
  demo: boolean; oldSession: boolean; onPreviewContinue: () => void; back: React.ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>Sign in with UC Davis Google</h1>
      <p>Use your UC Davis Google account. New here? Signing in creates your account. We don&rsquo;t save your Google name or photo.</p>
      {demo && <p className="onboarding-note">Student sign-in is unavailable in this preview. Google&rsquo;s button is shown switched off and nobody is signed in. Continue to walk through setup with sample furniture.</p>}
      {oldSession && <p className="onboarding-note">This browser has an older kind of sign-in that can&rsquo;t be used here any more. Continue with UC Davis Google instead.</p>}
      {/* After sign-in this step re-renders: the name box if the account has no name, otherwise the next step. */}
      <GoogleSignIn
        disabled={demo}
        leading={back}
        disabledAction={<button type="button" className="button primary" onClick={onPreviewContinue}>Continue in preview<Icon name="arrow" size={18} /></button>}
      />
    </>
  );
}

/** The first name other students see. Never filled in from Google; skipping it shows "Aggie student". */
function NameStep({ onDone, headingRef }: { onDone: () => void; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const { saveDisplayName } = useMarketplace();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (!name.trim()) { setError("Enter a first name, or choose Skip."); return; }
    setBusy(true);
    try { await saveDisplayName(name); onDone(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>What should other students call you?</h1>
      <p>You&rsquo;re signed in. Add the first name you&rsquo;d like other students to see.</p>
      <form className="auth-form" onSubmit={submit}>
        <label className="form-field">First name<input maxLength={40} autoComplete="given-name" value={name} onChange={e => setName(e.target.value)} /><small>Shown on your listings and messages. If you skip this, you&rsquo;ll appear as &ldquo;{DEFAULT_NAME}&rdquo;.</small></label>
        {error && <div role="alert" className="inline-error">{error}</div>}
        <div className="onboarding-actions"><button type="button" className="button" disabled={busy} onClick={onDone}>Skip</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Please wait…" : "Continue"}<Icon name="arrow" size={18} /></button></div>
      </form>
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
      <p>UC Davis Google sign-in keeps this a student community. It doesn&rsquo;t guarantee anyone&rsquo;s safety — these keep pickups smooth.</p>
      <ul className="safety-list" style={{ marginTop: 16 }}>{GUIDELINES.map(g => <li key={g}>{g}</li>)}</ul>
      <label className="onboarding-agree"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />I understand and agree to these community guidelines.</label>
      {error && <div role="alert" className="inline-error">{error}</div>}
      <div className="onboarding-actions">{back}<button type="button" className="button primary" disabled={busy || !agreed} onClick={onFinish}>Finish<Icon name="check" size={18} /></button></div>
    </>
  );
}
