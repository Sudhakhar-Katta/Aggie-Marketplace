"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { type Listing } from '@/lib/domain';
import { constraints, encode, initialState, learn, noConstraints, pairKey, pickPair, recommend, validateState, type Choice, type Constraints, type PreferenceState } from '@/lib/preferences';
import { preferenceStorageKey, useMarketplace } from './marketplace-provider';
import { EmptyState, FurnitureGrid, Icon, LoadingState } from './ui';
import { FurnitureCard } from './furniture-card';

interface Comparison { id: string; a: Listing; b: Listing; repeat?: boolean }
interface Result { comparison: Comparison | null; recommendations: Listing[]; state: PreferenceState }
/**
 * Preview preference state. `seen` is in answer order (oldest first) so the oldest pair repeats first;
 * `round` counts answers (repeats included); `answered` holds recent comparison ids so a double submit can't train twice.
 */
interface PreviewPreferences { state: PreferenceState; seen: string[]; round?: number; answered?: string[] }

/** `compact` (onboarding): just the pair and its status, without the recommendations below it. */
export function PreferenceDiscovery({ filters = noConstraints, onClearFilters, compact = false }: { filters?: Constraints; onClearFilters?: () => void; compact?: boolean }) {
  const { demo, user, preferenceUid, listings, blocked, uid } = useMarketplace();
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [feedback, setFeedback] = useState('');
  const pending = useRef<{ comparisonId: string; idempotencyKey: string; choice: Choice } | null>(null);
  const lock = useRef(false), region = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const shown = useRef<Comparison | null>(null);
  async function api(body: object) {
    if (!user) throw new Error('Sign in to learn your preferences.');
    const response = await fetch('/api/preferences', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify(body), cache: 'no-store' });
    const data = await response.json(); if (!response.ok) throw new Error(data.error); return data;
  }
  function previewState(): PreviewPreferences {
    const raw = localStorage.getItem(preferenceStorageKey(preferenceUid));
    const value = raw ? JSON.parse(raw) : { state: initialState(), seen: [] };
    validateState(value.state); if (!Array.isArray(value.seen)) value.seen = [];
    return value as PreviewPreferences;
  }
  async function load() {
    if (lock.current || !preferenceUid) return;
    lock.current = true; setBusy(true); setError(''); const version = generation.current;
    // Never hand back the pair that's on screen when another pair exists.
    const current = shown.current;
    try {
      let data: Result;
      if (demo) {
        const stored = previewState(), ranked = recommend(listings.filter(i => !blocked.includes(i.ownerId)), uid, constraints(filters), stored.state);
        const pick = pickPair(ranked, stored.state, { uid: preferenceUid, round: stored.round ?? stored.seen.length, seen: new Set(stored.seen), exclude: current ? pairKey(current.a.id, current.b.id) : null, allowCrossCategory: true });
        data = { comparison: pick ? { id: crypto.randomUUID(), a: pick.pair[0], b: pick.pair[1], repeat: pick.repeat } : null, recommendations: ranked.slice(0, 12), state: stored.state };
      } else data = await api({ action: 'next', constraints: filters, ...(current ? { exclude: [current.a.id, current.b.id] } : {}) });
      if (version === generation.current) { pending.current = null; shown.current = data.comparison; setResult(data); }
    } catch (e) { if (version === generation.current) setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  useEffect(() => {
    generation.current++; setResult(null); pending.current = null; shown.current = null;
    if (!preferenceUid) return;
    const timer = setTimeout(() => { void load(); }, 0);
    return () => { clearTimeout(timer); generation.current++; };
  }, [preferenceUid]); // eslint-disable-line react-hooks/exhaustive-deps -- defer so Strict Mode cleanup cannot strand an in-flight initial load.
  async function choose(choice: Choice) {
    if (lock.current || !result?.comparison) return;
    const pair = result.comparison;
    if (pending.current && pending.current.choice !== choice) { setError('Retry your original choice or load another pair.'); return; }
    pending.current ??= { comparisonId: pair.id, idempotencyKey: crypto.randomUUID(), choice };
    lock.current = true; setBusy(true); setError('');
    try {
      if (demo) {
        const a = listings.find(item => item.id === pair.a.id), b = listings.find(item => item.id === pair.b.id);
        if (!a || !b || a.id === b.id) throw new Error('Furniture is no longer eligible. Load another pair.');
        const current = previewState(), key = pairKey(pair.a.id, pair.b.id), answered = current.answered ?? [];
        // Consumption is per comparison id, so a repeated pair can be answered again.
        if (!answered.includes(pair.id)) localStorage.setItem(preferenceStorageKey(preferenceUid), JSON.stringify({
          state: learn(current.state, encode(a), encode(b), choice),
          seen: [...current.seen.filter(k => k !== key), key],
          round: (current.round ?? current.seen.length) + 1,
          answered: [...answered, pair.id].slice(-50),
        } satisfies PreviewPreferences));
      } else await api({ action: 'submit', ...pending.current });
      pending.current = null; setFeedback(choice === 'skip' ? 'Pair skipped. Preferences unchanged.' : demo ? 'Preview preference saved in this browser.' : 'Preference saved.');
      lock.current = false; await load(); region.current?.focus({ preventScroll: true });
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  const comparison = result?.comparison;
  // Launch day: nothing from other students at all, so "clear your filters" wouldn't help.
  const nothingListed = !listings.some(item => item.status === 'available' && !item.hidden && item.ownerId !== uid && !blocked.includes(item.ownerId));
  return <section className="comparison-workspace" aria-label="Learn furniture preferences">
    {error && <div className="inline-error" role="alert">{error} Retry your original choice, or select Load another pair below.</div>}
    <div ref={region} tabIndex={0} role="region" aria-label="Compare furniture. Left arrow chooses A, right arrow chooses B, down arrow skips." aria-busy={busy} onKeyDown={e => { if (e.repeat || e.target !== e.currentTarget) return; const choice = e.key === 'ArrowLeft' ? 'selectedA' : e.key === 'ArrowRight' ? 'selectedB' : e.key === 'ArrowDown' ? 'skip' : null; if (choice) { e.preventDefault(); void choose(choice); } }}>
      {!result && (busy || !preferenceUid) && <LoadingState label="Finding your next comparison" count={2} />}
      {comparison ? <>
        {comparison.repeat && <p className="info-note comparison-repeat">You&rsquo;ve seen this pair before.</p>}
        <div className="preference-pair">{([comparison.a, comparison.b]).map((item, i) => <FurnitureCard eager key={`${comparison.id}-${item.id}`} item={item} side={i === 0 ? 'A' : 'B'} busy={busy} onPick={() => void choose(i === 0 ? 'selectedA' : 'selectedB')} />)}</div>
        <div className="comparison-footer"><button type="button" className="button" disabled={busy} onClick={e => { if (e.detail <= 1) void choose('skip'); }}>Neither</button><p>Skipping won’t change your preferences.</p></div>
      </> : result && !busy && nothingListed ? <EmptyState title="Nothing listed yet." action={<Link href="/sell" className="button primary">Sell an item</Link>}>The marketplace is new. Moving out? Your listing could be the first one students see.</EmptyState>
      : result && !busy && <EmptyState title="Not enough furniture matches your filters yet" action={onClearFilters ? <button type="button" className="button primary" onClick={onClearFilters}>Clear filters</button> : undefined}>Compare needs at least two available listings. Clear your filters to compare everything that&rsquo;s available.</EmptyState>}
    </div>
    <p className="preference-status" role="status" aria-live="polite">{comparison && <>{comparison.a.category === comparison.b.category ? comparison.a.category : `${comparison.a.category} vs ${comparison.b.category}`} &middot; </>}{busy ? 'Loading preferences…' : feedback} {result && `${result.state.interactionCount} comparisons learned.`}</p>
    {!compact && <button type="button" className="text-button" disabled={busy || (!!result && !comparison)} onClick={() => void load()}>Load another pair</button>}
    {demo && !compact && <p className="comparison-preview-note">Preview learning stays in this browser. Sign in to keep it on your account.</p>}
    {result && !compact && result.recommendations.length > 0 && <><header className="recommendation-heading"><h2>Your next finds</h2><p>{result.state.interactionCount ? 'Ranked using your comparisons, with exploration in upcoming pairs.' : 'A varied selection while you get started.'}</p></header><FurnitureGrid listings={result.recommendations} /></>}
  </section>;
}
