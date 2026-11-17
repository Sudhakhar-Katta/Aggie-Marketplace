"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { areas, categories, priceLabel, type Listing } from '@/lib/domain';
import { constraints, encode, initialState, learn, noConstraints, pairKey, recommend, selectPair, validateState, type Choice, type Constraints, type PreferenceState } from '@/lib/preferences';
import { useMarketplace } from './marketplace-provider';
import { EmptyState, FurniturePhoto, FurnitureGrid, Icon, LoadingState } from './ui';

interface Result { comparison: { id: string; a: Listing; b: Listing } | null; recommendations: Listing[]; state: PreferenceState }
export function PreferenceDiscovery() {
  const { demo, user, uid, listings, blocked, saved, toggleSave } = useMarketplace();
  const [filters, setFilters] = useState<Constraints>(noConstraints);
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
        const current = previewState(), key = pairKey(pair.a.id, pair.b.id);
        if (!current.seen.includes(key)) localStorage.setItem(`aggie-preferences-v1-${uid}`, JSON.stringify({ state: learn(current.state, encode(pair.a), encode(pair.b), choice), seen: [...current.seen, key] }));
      } else await api({ action: 'submit', ...pending.current });
      pending.current = null; setFeedback(choice === 'skip' ? 'Pair skipped. Preferences unchanged.' : demo ? 'Preview preference saved in this browser.' : 'Preference saved.');
      lock.current = false; await load(); region.current?.focus({ preventScroll: true });
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section aria-label="Learn furniture preferences">
    <header className="preference-heading"><span className="eyebrow">A SPACE THAT FEELS LIKE YOU</span><h2>Which feels more like home?</h2><p>Two good finds. Choose the one you love, and help shape what comes next.</p></header>
    {demo && <p className="info-note">Preview learning stays in this browser. Sign in to a configured marketplace for account persistence.</p>}
    <form className="preference-filters" onSubmit={e => { e.preventDefault(); void load(); }}>
      <label>Maximum price<input type="number" min="0" max="10000" value={filters.maxPrice ?? ''} onChange={e => setFilters({ ...filters, maxPrice: e.target.value === '' ? null : Number(e.target.value) })} /></label>
      <label>Category<select value={filters.category} onChange={e => setFilters({ ...filters, category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Pickup area<select value={filters.area} onChange={e => setFilters({ ...filters, area: e.target.value })}><option value="">Any area</option>{areas.map(a => <option key={a}>{a}</option>)}</select></label>
      <button className="button" disabled={busy}>Apply filters / load another pair</button>
    </form>
    {error && <div className="inline-error" role="alert">{error} Retry the same choice, or use “load another pair” above.</div>}
    <p className="preference-status" role="status" aria-live="polite">{busy ? 'Loading preferences…' : feedback} {result && `${result.state.interactionCount} comparisons learned.`}</p>
    <div ref={region} tabIndex={0} role="region" aria-label="Compare furniture. Left arrow chooses A, right arrow chooses B, down arrow skips." aria-busy={busy} onKeyDown={e => { if (e.target !== e.currentTarget) return; const choice = e.key === 'ArrowLeft' ? 'selectedA' : e.key === 'ArrowRight' ? 'selectedB' : e.key === 'ArrowDown' ? 'skip' : null; if (choice) { e.preventDefault(); void choose(choice); } }}>
      {!result && busy && <LoadingState label="Finding your next comparison" count={2} />}
      {result?.comparison ? <><div className="preference-pair">{([result.comparison.a, result.comparison.b]).map((item, i) => <article className="preference-card" key={`${result.comparison!.id}-${item.id}`} aria-label={`Option ${i === 0 ? 'A' : 'B'}: ${item.title}`}>
        <div className="preference-photo"><FurniturePhoto src={item.imageUrls[0]} title={item.title} eager /><span className="comparison-letter" aria-hidden="true">{i === 0 ? 'A' : 'B'}</span></div>
        <div className="card-copy"><div className="comparison-meta"><strong className="comparison-price">{priceLabel(item.price)}</strong><span className="condition-badge">{item.condition}</span></div><h3>{item.title}</h3><p><Icon name="pin" size={16} />{item.area} · {item.dimensions}</p>
        <button className="button primary choose-button" aria-label={`Choose this: ${i === 0 ? 'A' : 'B'}`} disabled={busy} onClick={() => void choose(i === 0 ? 'selectedA' : 'selectedB')}>Choose this<Icon name="arrow" size={18} /></button>
        <div className="comparison-secondary"><button className="text-button" aria-pressed={saved.includes(item.id)} disabled={busy} onClick={async () => { try { await toggleSave(item.id); } catch (e) { setError((e as Error).message); } }}><Icon name="heart" size={16} />{saved.includes(item.id) ? 'Unsave' : 'Save'} {i === 0 ? 'A' : 'B'}</button>
        <Link className="text-link" href={`/listings/${item.id}`} aria-label={`View details for ${i === 0 ? 'A' : 'B'}`}>View details<Icon name="arrow" size={16} /></Link></div></div>
      </article>)}</div><div className="comparison-footer"><button className="button" disabled={busy} onClick={() => void choose('skip')}>Skip both<Icon name="close" size={16} /></button><p>No favorite? Skipping won’t change your preferences.</p></div></> : result && !busy && <EmptyState icon="sparkles" title="No new pairs match your filters." action={<Link className="button primary" href="/">Browse all furniture</Link>}>Try another category or budget, or explore the available finds below.</EmptyState>}
    </div>
    {result && <><header className="recommendation-heading"><span className="eyebrow">KEEP EXPLORING</span><h2>Your next finds</h2><p>{result.state.interactionCount ? 'Ranked using your comparisons, with exploration in upcoming pairs.' : 'A varied selection while you get started.'}</p></header><FurnitureGrid listings={result.recommendations} /></>}
  </section>;
}
