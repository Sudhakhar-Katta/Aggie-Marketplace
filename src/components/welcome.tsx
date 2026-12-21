"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { areas, conditions, defaultShoppingFilters, matchesShoppingFilters, type Listing } from "@/lib/domain";
import { comparisonConstraints, noConstraints } from "@/lib/preferences";
import { budgetOptions, defaultOnboarding, firstUnfinishedStep, moveTimingLabels, moveTimings, onboardingCategories, recordStep, STEP_COUNT, stepNumber, type Intent, type MoveTiming, type Onboarding, type SkippableStep } from "@/lib/onboarding";
import { RESUME_SESSION_KEY, resolveAfterName } from "@/lib/routing";
import { saveError } from "@/lib/auth-client";
import { DEFAULT_NAME, useMarketplace } from "./marketplace-provider";
import { GoogleSignIn } from "./google-sign-in";
import { FurnitureGrid, PriceTag, TilePhoto, Wordmark } from "./ui";
import { cleanedPhoto } from "@/lib/photos";
import { PreferenceDiscovery } from "./preference-discovery";
import { useLaunch } from "./launch";
import { InviteForm } from "./opens-soon";
import { useUrlParams } from "./url-params";

const GUIDELINES = [
  "Share a general pickup area, never your exact address.",
  "Meet in a public place where practical, and bring a friend for pickup.",
  "Pickup only. There's no shipping or delivery on Aggie Marketplace.",
  "Inspect the furniture and agree on payment before you hand anything over.",
  "Report or block anything that feels off.",
];

// Module-scoped so a parent re-render (e.g. a form error) never remounts the step and clears inputs.
function OnboardingShell({ step, edit, home = false, done = false, children }: { step: number; edit: boolean; home?: boolean; done?: boolean; children: React.ReactNode }) {
  // "Finish later": members (and the preview visitor) go to their dashboard, and `/` won't send them straight back
  // here this session; a signed-out visitor goes to the landing page.
  const later = () => { if (home) try { sessionStorage.setItem(RESUME_SESSION_KEY, "1"); } catch { /* storage blocked: `/` may resume once */ } };
  return (
    <div className="onboarding">
      <div className="onboarding-bar">
        <Wordmark href={home ? "/dashboard" : "/"} />
        {!done && <Link href={home ? "/dashboard" : "/"} className="onboarding-finish" onClick={later}>Finish later</Link>}
      </div>
      {step > 1 && !done && <div className="onboarding-progress">
        <p>{edit ? "Editing your setup" : `Step ${step} of ${STEP_COUNT}`}</p>
        {!edit && <div className="onboarding-track" aria-hidden="true">{Array.from({ length: STEP_COUNT }, (_, i) => <span key={i} className={i < step ? "is-done" : undefined} />)}</div>}
      </div>}
      <section className="onboarding-step">{children}</section>
    </div>
  );
}

const NO_PARAMS = new URLSearchParams();

/** Four available pieces for the welcome screen, cleaned photos first. Empty until real listings can be read. */
function welcomeTiles(listings: Listing[]): Listing[] {
  const available = listings.filter(item => item.status === "available" && !item.hidden);
  const cleaned = available.filter(item => cleanedPhoto(item.imageUrls[0]));
  return [...cleaned, ...available.filter(item => !cleaned.includes(item))].slice(0, 4);
}

/** `/welcome`. With no query string it is step 1 for everyone, signed in or not, so step 1 is the first HTML. */
export function WelcomeFlow() {
  const { params, reader } = useUrlParams();
  return <>{reader}<WelcomeSteps searchParams={params ?? NO_PARAMS} /></>;
}

function WelcomeSteps({ searchParams }: { searchParams: URLSearchParams }) {
  const router = useRouter();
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
  // Before launch (early sellers mode) there are no other students' pieces to compare or pick from.
  const { closed, day } = useLaunch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const buildHref = (n: number) => `/welcome?step=${n}${edit ? "&edit=1" : ""}`;
  const goStep = (n: number, replace = false) => (replace ? router.replace(buildHref(n)) : router.push(buildHref(n)));
  const marked = (id: SkippableStep, how: "skipped" | "answered") => recordStep(onboarding?.skippedSteps ?? [], id, how);
  const pairs = step === SETUP && !edit && !closed && searchParams.get("pairs") === "1";
  const done = step === GUIDELINES_STEP && onboarding?.completedAt != null;
  const home = demo || member;
  const shell = { step, edit, home, done };
  // Where a member who opens step 1 picks up: the dashboard once finished, else the first unfinished step.
  const resumeHref = onboarding?.completedAt != null ? "/dashboard"
    : buildHref(Math.max(2, firstUnfinishedStep(onboarding ?? defaultOnboarding, { signedIn: true, member: true, named })));

  // Move focus to the new heading whenever the screen changes (a step, the pairs screen, or the finish screen).
  useEffect(() => { headingRef.current?.focus(); setError(""); }, [step, pairs, done]);

  // Never trap a signed-out visitor on a post-account step; a named member skips the account step.
  // Waits for `loading`: sign-in state (and the saved setup) arrive after mount.
  useEffect(() => {
    if (demo || loading) return;
    if (edit && !member) { router.replace("/profile"); return; }
    // Signing in and making an account are the same Google button, on one screen: /login. It sends a new account
    // back here for the name and the setup steps (resolveAuthPage), keeping `next`.
    if (!edit && !member) { router.replace(next ? `/login?next=${encodeURIComponent(next)}` : "/login"); return; }
    if (!edit && step === 2 && member && named) router.replace(afterName);
    // A member never sees "Create account / I already have an account".
    if (!edit && step === 1 && member) router.replace(resumeHref);
  }, [demo, loading, edit, step, user, member, named, afterName, resumeHref]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = (n: number, label = "Back") => (
    <button type="button" className="text-link back-link" onClick={() => goStep(n)}>{label}</button>
  );

  // Step 1 — Welcome (signed-out)
  if (step === 1) {
    if (!demo && !member) return <OnboardingShell {...shell}><h1 ref={headingRef} tabIndex={-1}>Sign in or make your account</h1><p role="status">Loading…</p></OnboardingShell>;
    if (!demo && !loading && member) return <OnboardingShell {...shell}><h1 ref={headingRef} tabIndex={-1}>Picking up where you left off</h1><p role="status">Loading…</p></OnboardingShell>;
    return (
      <OnboardingShell {...shell}>
        {closed ? <>
          <h1 ref={headingRef} tabIndex={-1}>Aggie Marketplace opens {day}.</h1>
          <p>Make your account now and you&rsquo;re ready on day one. If you have an invite, you can list furniture early. Setting up takes about a minute.</p>
        </> : <>
          <h1 ref={headingRef} tabIndex={-1}>Furniture from UC Davis students who are moving out.</h1>
          <p>Browse pieces near campus, message the seller, and pick it up yourself. Setting up takes about a minute.</p>
        </>}
        {!closed && welcomeTiles(listings).length === 4 && <ul className="onboarding-tiles" aria-hidden="true">{welcomeTiles(listings).map(item => <li key={item.id}><TilePhoto listing={item} sizes="45vw" label={false} /><PriceTag price={item.price} className="card-price" /></li>)}</ul>}
        <dl className="onboarding-values">
          <div><dt>UC Davis Google sign-in only</dt><dd>Every account belongs to a student. No new password.</dd></div>
          <div><dt>Pickup around Davis</dt><dd>No shipping, no couriers.</dd></div>
        </dl>
        <div className="onboarding-actions is-stacked">
          {/* A link, not a button: step 1 is in the first HTML, and a link works before the page's JavaScript has loaded. */}
          <Link href={buildHref(2)} className="button primary">Create account</Link>
          <Link href="/login" className="text-link">I already have an account</Link>
        </div>
      </OnboardingShell>
    );
  }

  // Step 2 — UC Davis Google sign-in, then the first name (asked whenever the account has none, even from /login).
  if (step === 2) {
    // While loading, or while a named member is being sent on, show a status instead of the button.
    if (!demo && (loading || !member || named)) return <OnboardingShell {...shell}><h1 ref={headingRef} tabIndex={-1}>Sign in with UC Davis Google</h1><p role="status">Loading…</p></OnboardingShell>;
    if (!demo && member && !named) {
      return <OnboardingShell {...shell}><NameStep headingRef={headingRef} onDone={() => router.replace(afterName)} /></OnboardingShell>;
    }
    return <OnboardingShell {...shell}><SignInStep demo={demo} onPreviewContinue={() => goStep(INTENT)} back={back(1)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 3 — What brings you here?
  if (step === INTENT) {
    return <OnboardingShell {...shell}><IntentStep onboarding={onboarding} busy={busy} setBusy={setBusy} setError={setError}
      onContinue={async (intent, moveTiming) => { setBusy(true); try { const partial: Partial<Onboarding> = { intent, skippedSteps: marked("intent", "answered") }; if (moveTiming) partial.moveTiming = moveTiming; await saveOnboarding(partial); edit ? router.push("/profile") : goStep(SETUP); } catch (e) { setError(saveError(e)); } finally { setBusy(false); } }}
      onSkip={async () => { setBusy(true); try { await saveOnboarding({ skippedSteps: marked("intent", "skipped") }); edit ? router.push("/profile") : goStep(SETUP); } catch (e) { setError(saveError(e)); } finally { setBusy(false); } }}
      error={error} back={edit ? <Link href="/profile" className="text-link back-link">Back</Link> : back(2)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 4, second screen — same-category Compare pairs (optional), before the guidelines.
  if (pairs) {
    return <OnboardingShell {...shell}><CompareStep onboarding={onboarding} headingRef={headingRef}
      back={<button type="button" className="text-link back-link" onClick={() => goStep(SETUP)}>Back</button>}
      onDone={() => goStep(GUIDELINES_STEP)} /></OnboardingShell>;
  }

  // Step 4 — Your setup
  if (step === SETUP) {
    return <OnboardingShell {...shell}><SetupStep onboarding={onboarding} busy={busy} setError={setError} error={error}
      onContinue={async setup => { setBusy(true); try { await saveOnboarding({ ...setup, skippedSteps: marked("setup", "answered") }); edit ? router.push("/profile") : closed ? goStep(GUIDELINES_STEP) : router.push(`/welcome?step=${SETUP}&pairs=1`); } catch (e) { setError(saveError(e)); } finally { setBusy(false); } }}
      onSkip={async () => { setBusy(true); try { await saveOnboarding({ skippedSteps: marked("setup", "skipped") }); edit ? router.push("/profile") : goStep(GUIDELINES_STEP); } catch (e) { setError(saveError(e)); } finally { setBusy(false); } }}
      back={back(INTENT)} headingRef={headingRef} /></OnboardingShell>;
  }

  // Step 5 — Community guidelines + finish
  return <OnboardingShell {...shell}><GuidelinesStep onboarding={onboarding} listings={listings} blocked={blocked} busy={busy} error={error} setError={setError}
    onFinish={async () => { setBusy(true); try { const now = Date.now(); await saveOnboarding({ guidelinesAcceptedAt: now, completedAt: now }); notify("You're all set. Welcome to Aggie Marketplace."); } catch (e) { setError(saveError(e)); } finally { setBusy(false); } }}
    back={back(SETUP)} headingRef={headingRef} /></OnboardingShell>;
}

function SignInStep({ demo, onPreviewContinue, back, headingRef }: {
  demo: boolean; onPreviewContinue: () => void; back: React.ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>Sign in with UC Davis Google</h1>
      <p>Use your UC Davis Google account. New here? Signing in creates your account. We don&rsquo;t save your Google name or photo.</p>
      {demo && <p className="onboarding-note">Student sign-in is unavailable in this preview. Google&rsquo;s button is shown switched off and nobody is signed in. Continue to walk through setup with sample furniture.</p>}
      {/* After sign-in this step re-renders: the name box if the account has no name, otherwise the next step. */}
      <GoogleSignIn
        disabled={demo}
        leading={back}
        disabledAction={<button type="button" className="button primary" onClick={onPreviewContinue}>Continue in preview</button>}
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
    catch (e) { setError(saveError(e)); setBusy(false); }
  }
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>What should other students call you?</h1>
      <p>You&rsquo;re signed in. Add the first name you&rsquo;d like other students to see.</p>
      <form className="auth-form" onSubmit={submit}>
        <label className="form-field">First name<input maxLength={40} autoComplete="given-name" value={name} onChange={e => setName(e.target.value)} /><small>Shown on your listings and messages. If you skip this, you&rsquo;ll appear as &ldquo;{DEFAULT_NAME}&rdquo;.</small></label>
        {error && <div role="alert" className="inline-error">{error}</div>}
        <div className="onboarding-actions"><button type="button" className="text-link skip-link-button" disabled={busy} onClick={onDone}>Skip</button><button className="button primary" type="submit" disabled={busy}>{busy ? "Please wait…" : "Continue"}</button></div>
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
      <p>This decides what you see first. You can change it later.</p>
      <div className="option-grid" role="group" aria-label="What brings you here?">
        {options.map(o => <button key={o.value} type="button" className="option-card" aria-pressed={intent === o.value} onClick={() => setIntent(o.value)}>{o.label}<small>{o.hint}</small></button>)}
      </div>
      <fieldset className="onboarding-fieldset onboarding-move">
        <legend>When do you move? <span className="optional">(optional)</span></legend>
        <div className="chip-wrap is-segmented">
          {moveTimings.map(t => <button key={t} type="button" className={`chip ${moveTiming === t ? "selected" : ""}`} aria-pressed={moveTiming === t} onClick={() => setMoveTiming(current => current === t ? undefined : t)}>{moveTimingLabels[t]}</button>)}
        </div>
      </fieldset>
      {error && <div role="alert" className="inline-error">{error}</div>}
      <div className="onboarding-actions">{back}<button type="button" className="text-link skip-link-button" disabled={busy} onClick={onSkip}>Skip</button><button type="button" className="button primary" disabled={busy} onClick={() => onContinue(intent, moveTiming)}>Continue</button></div>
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
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>Your setup</h1>
      <p>All optional. It filters Browse and Discover for you, and you can change it later.</p>

      <fieldset className="onboarding-fieldset">
        <legend>Categories you need</legend>
        <div className="chip-wrap is-checks">{onboardingCategories.map(c => <button key={c} type="button" className={`chip ${setup.categories.includes(c) ? "selected" : ""}`} aria-pressed={setup.categories.includes(c)} onClick={() => toggleCategory(c)}>{c}</button>)}</div>
      </fieldset>

      <fieldset className="onboarding-fieldset">
        <legend>Budget per item</legend>
        <div className="chip-wrap is-segmented">{budgetOptions.map(b => <button key={b.label} type="button" className={`chip ${setup.maxPrice === b.value ? "selected" : ""}`} aria-pressed={setup.maxPrice === b.value} onClick={() => setSetup(s => ({ ...s, maxPrice: b.value }))}>{b.label}</button>)}</div>
      </fieldset>

      <label className="form-field">Pickup area<select value={setup.area} onChange={e => setSetup(s => ({ ...s, area: e.target.value }))}><option value="">Anywhere in Davis</option>{areas.map(a => <option key={a} value={a}>{a}</option>)}</select></label>

      <fieldset className="onboarding-fieldset">
        <legend>Lowest condition you&rsquo;d accept</legend>
        <div className="chip-wrap is-segmented"><button type="button" className={`chip ${setup.minCondition === "" ? "selected" : ""}`} aria-pressed={setup.minCondition === ""} onClick={() => setSetup(s => ({ ...s, minCondition: "" }))}>Any</button>{conditions.map(c => <button key={c} type="button" className={`chip ${setup.minCondition === c ? "selected" : ""}`} aria-pressed={setup.minCondition === c} onClick={() => setSetup(s => ({ ...s, minCondition: c }))}>{c}</button>)}</div>
      </fieldset>

      {error && <div role="alert" className="inline-error">{error}</div>}
      <div className="onboarding-actions">{back}<button type="button" className="text-link skip-link-button" disabled={busy} onClick={onSkip}>Skip for now</button><button type="button" className="button primary" disabled={busy} onClick={() => onContinue(setup)}>Continue</button></div>
    </>
  );
}

/** Optional: a few same-category pairs so Discover starts with a feel for the student's taste. */
function CompareStep({ onboarding, back, onDone, headingRef }: {
  onboarding: Onboarding | null; back: React.ReactNode; onDone: () => void; headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  // "Clear filters" in the Compare empty state widens only these pairs, never the saved setup.
  const [all, setAll] = useState(false);
  const filters = useMemo(() => all ? noConstraints : comparisonConstraints({ ...defaultShoppingFilters, maxPrice: onboarding?.maxPrice ?? null, condition: onboarding?.minCondition ?? "", area: onboarding?.area ?? "" }), [all, onboarding?.maxPrice, onboarding?.minCondition, onboarding?.area]);
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>Which would you rather have?</h1>
      <p>Pick one from each pair. About three pairs is enough to sharpen your picks. Optional.</p>
      <PreferenceDiscovery key={JSON.stringify(filters)} filters={filters} onClearFilters={() => setAll(true)} compact />
      <div className="onboarding-actions">{back}<button type="button" className="text-link skip-link-button" onClick={onDone}>Skip</button><button type="button" className="button primary" onClick={onDone}>Continue</button></div>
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
  const { closed, canSell, day } = useLaunch();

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
    const showBuy = !closed && (intent === "buy" || intent === "both");
    // Before launch, selling is the one thing to do, whatever the student came for.
    const showSell = closed ? !!canSell : intent === "sell" || intent === "both";
    return (
      <>
        <h1 ref={headingRef} tabIndex={-1}>You&rsquo;re all set.</h1>
        <p>{closed ? <>Welcome to Aggie Marketplace. Everything opens {day}.</> : <>Welcome to Aggie Marketplace. Here&rsquo;s a good place to start.</>}</p>
        {closed && canSell === false && <div className="onboarding-picks">
          <h2>Got an invite?</h2>
          <p>Invited students can list furniture before launch. Enter your code, or come back {day}.</p>
          <InviteForm />
        </div>}
        {showBuy && <div className="onboarding-picks">
          <h2>Your picks</h2>
          {picks.length ? picks.map(group => <div key={group.category} className="onboarding-pick-group">{group.category !== "All furniture" && <h3>{group.category}</h3>}<FurnitureGrid listings={group.items} /></div>) : <p className="onboarding-note">No matches for your setup yet. Browse everything to get started.</p>}
          <div className="onboarding-actions is-inline"><Link href="/discover" className="button primary">Teach Discover your taste</Link></div>
        </div>}
        {showSell && <div className="onboarding-picks">
          <h2>List your first item</h2>
          <p>{closed ? <>List it now and it&rsquo;s waiting for buyers on {day}. It takes a couple of minutes.</> : <>Pass a piece on to the next Aggie. It takes a couple of minutes.</>}</p>
          <div className="onboarding-actions is-inline"><Link href="/sell" className="button primary">List an item</Link></div>
        </div>}
        <div className="onboarding-actions is-inline"><Link href="/dashboard" className="button">Go to your dashboard</Link></div>
        {closed || (!showBuy && !showSell) ? null : <p className="onboarding-browse"><Link href="/browse" className="text-link">Go to Browse</Link></p>}
      </>
    );
  }

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>A few community guidelines</h1>
      <p>UC Davis Google sign-in keeps this a student community. It doesn&rsquo;t guarantee anyone&rsquo;s safety; these keep pickups smooth.</p>
      <ol className="onboarding-guidelines">{GUIDELINES.map(g => <li key={g}>{g}</li>)}</ol>
      <label className="onboarding-agree"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />I understand and agree to these community guidelines.</label>
      {!agreed && <p id="guidelines-finish-hint" className="field-help">Tick &ldquo;I agree&rdquo; to finish.</p>}
      {error && <div role="alert" className="inline-error">{error}</div>}
      <div className="onboarding-actions">{back}<button type="button" className="button primary" disabled={busy || !agreed} aria-describedby={agreed ? undefined : "guidelines-finish-hint"} onClick={onFinish}>Finish</button></div>
    </>
  );
}
