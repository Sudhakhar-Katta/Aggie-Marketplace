"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { type Listing } from '@/lib/domain';
import { canCompare, constraints, encode, initialState, learn, noConstraints, pairKey, recommend, selectPair, validateState, type Choice, type Constraints, type PreferenceState } from '@/lib/preferences';
import { useMarketplace } from './marketplace-provider';
import { EmptyState, FurnitureGrid, Icon, LoadingState } from './ui';
import { FurnitureCard } from './furniture-card';

interface Result { comparison: { id: string; a: Listing; b: Listing } | null; recommendations: Listing[]; state: PreferenceState }

export function PreferenceDiscovery({ filters = noConstraints }: { filters?: Constraints }) {
  const { demo, user, uid, listings, blocked } = useMarketplace();
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [feedback, setFeedback] = useState('');
  const pending = useRef<{ comparisonId: string; idempotencyKey: string; choice: Choice } | null>(null);
  const lock = useRef(false), region = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  async function api(body: object) {
    if (!user) throw new Error('Sign in to learn your preferences.');
    const response = await fetch('/api/preferences', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify(body), cache: 'no-store' });
    const data = await response.json(); if (!response.ok) throw new Error(data.error); return data;
  }
  function previewState() {
    const raw = localStorage.getItem(`aggie-preferences-v1-${uid}`);
    const value = raw ? JSON.parse(raw) : { state: initialState(), seen: [] };
    validateState(value.state); return value as { state: PreferenceState; seen: string[] };
  }
  async function load() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); const version = generation.current;
    try {
      let data: Result;
      if (demo) {
        const { state, seen } = previewState(), ranked = recommend(listings.filter(i => !blocked.includes(i.ownerId)), uid, constraints(filters), state);
        const pair = selectPair(ranked, state, new Set(seen), seen.length);
        data = { comparison: pair ? { id: crypto.randomUUID(), a: pair[0], b: pair[1] } : null, recommendations: ranked.slice(0, 12), state };
      } else data = await api({ action: 'next', constraints: filters });
      if (data.comparison && !canCompare(data.comparison.a, data.comparison.b)) throw new Error('Comparisons require two listings in the same category. Load another pair.');
      if (version === generation.current) { pending.current = null; setResult(data); }
    } catch (e) { if (version === generation.current) setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  useEffect(() => {
    generation.current++; setResult(null); pending.current = null;
    const timer = setTimeout(() => { void load(); }, 0);
    return () => { clearTimeout(timer); generation.current++; };
  }, [uid]); // Defer so Strict Mode cleanup cannot strand an in-flight initial load.
  async function choose(choice: Choice) {
    if (lock.current || !result?.comparison) return;
    const pair = result.comparison;
    if (pending.current && pending.current.choice !== choice) { setError('Retry your original choice or load another pair.'); return; }
    pending.current ??= { comparisonId: pair.id, idempotencyKey: crypto.randomUUID(), choice };
    lock.current = true; setBusy(true); setError('');
    try {
      if (demo) {
        const a = listings.find(item => item.id === pair.a.id), b = listings.find(item => item.id === pair.b.id);
        if (!a || !b || !canCompare(a, b)) throw new Error('Comparisons require two listings in the same category. Load another pair.');
        const current = previewState(), key = pairKey(pair.a.id, pair.b.id);
        if (!current.seen.includes(key)) localStorage.setItem(`aggie-preferences-v1-${uid}`, JSON.stringify({ state: learn(current.state, encode(a), encode(b), choice), seen: [...current.seen, key] }));
      } else await api({ action: 'submit', ...pending.current });
      pending.current = null; setFeedback(choice === 'skip' ? 'Pair skipped. Preferences unchanged.' : demo ? 'Preview preference saved in this browser.' : 'Preference saved.');
      lock.current = false; await load(); region.current?.focus({ preventScroll: true });
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="comparison-workspace" aria-label="Learn furniture preferences">
    {error && <div className="inline-error" role="alert">{error} Retry your original choice, or select Load another pair below.</div>}
    <div ref={region} tabIndex={0} role="region" aria-label="Compare furniture. Left arrow chooses A, right arrow chooses B, down arrow skips." aria-busy={busy} onKeyDown={e => { if (e.repeat || e.target !== e.currentTarget) return; const choice = e.key === 'ArrowLeft' ? 'selectedA' : e.key === 'ArrowRight' ? 'selectedB' : e.key === 'ArrowDown' ? 'skip' : null; if (choice) { e.preventDefault(); void choose(choice); } }}>
      {!result && busy && <LoadingState label="Finding your next comparison" count={2} />}
      {result?.comparison ? <><div className="preference-pair">{([result.comparison.a, result.comparison.b]).map((item, i) => <FurnitureCard eager key={`${result.comparison!.id}-${item.id}`} item={item} side={i === 0 ? 'A' : 'B'} busy={busy} onPick={() => void choose(i === 0 ? 'selectedA' : 'selectedB')} />)}</div><div className="comparison-footer"><button className="button" disabled={busy} onClick={e => { if (e.detail <= 1) void choose('skip'); }}><Icon name="close" />Neither</button><p>Skipping won’t change your preferences.</p></div></> : result && !busy && <EmptyState icon="sparkles" title="No new same-category pairs match your filters." action={<Link className="button primary" href="/">Browse all furniture</Link>}>Compare requires two available listings in the same category. Try another category or budget, or explore the available finds below.</EmptyState>}
    </div>
    <p className="preference-status" role="status" aria-live="polite">{result?.comparison && <>{result.comparison.a.category} &middot; </>}{busy ? 'Loading preferences…' : feedback} {result && `${result.state.interactionCount} comparisons learned.`}</p>
    <button className="text-button" disabled={busy} onClick={() => void load()}>Load another pair</button>
    {demo && <p className="comparison-preview-note">Preview learning stays in this browser. Sign in for account persistence.</p>}
    {result && <><header className="recommendation-heading"><span className="eyebrow">KEEP EXPLORING</span><h2>Your next finds</h2><p>{result.state.interactionCount ? 'Ranked using your comparisons, with exploration in upcoming pairs.' : 'A varied selection while you get started.'}</p></header><FurnitureGrid listings={result.recommendations} /></>}
  </section>;
}
