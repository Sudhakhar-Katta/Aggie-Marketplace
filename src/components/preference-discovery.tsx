"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { areas, categories, priceLabel, type Listing } from '@/lib/domain';
import { canCompare, constraints, encode, initialState, learn, noConstraints, pairKey, recommend, selectPair, validateState, type Choice, type Constraints, type PreferenceState } from '@/lib/preferences';
import { useMarketplace } from './marketplace-provider';
import { EmptyState, FurniturePhoto, FurnitureGrid, Icon, LoadingState } from './ui';

interface Result { comparison: { id: string; a: Listing; b: Listing } | null; recommendations: Listing[]; state: PreferenceState }

function ComparisonCard({ item, side, busy, saved, onPick, onSave }: { item: Listing; side: string; busy: boolean; saved: boolean; onPick: () => void; onSave: () => Promise<void> }) {
  const [photo, setPhoto] = useState(0);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  async function save() {
    if (saveLock.current) return;
    saveLock.current = true; setSaving(true);
    try { await onSave(); }
    finally { saveLock.current = false; setSaving(false); }
  }
  return <article className="preference-card" aria-label={`Option ${side}: ${item.title}`}>
    <div className="preference-photo"><FurniturePhoto src={item.imageUrls[photo] ?? item.imageUrls[0]} title={`${item.title}, photo ${photo + 1}`} eager /><span className="comparison-letter" aria-hidden="true">{side}</span></div>
    <div className="comparison-thumbnails" role="group" aria-label={`Photos for ${side}`}>{item.imageUrls.map((url, index) => <button key={`${index}-${url}`} aria-label={`View photo ${index + 1} for ${side}`} aria-pressed={photo === index} onClick={() => setPhoto(index)}><FurniturePhoto src={url} title={`${item.title}, thumbnail ${index + 1}`} /></button>)}</div>
    <div className="comparison-copy"><div><h3>{item.title}</h3><p className="comparison-description">{item.description}</p></div><div className="comparison-meta"><strong className="comparison-price">{priceLabel(item.price)}</strong><p><Icon name="pin" size={16} />{item.area}</p><span className="sr-only comparison-category">{item.category}</span></div></div>
    <div className="comparison-actions"><button className="button choose-button" aria-label={`Pick this: ${side}`} disabled={busy} onClick={onPick}>Pick this</button><button className="button comparison-save" aria-label={`${saved ? 'Unsave' : 'Save'} ${side}`} title={saved ? 'Remove from saved' : 'Save for later'} aria-pressed={saved} disabled={busy || saving} onClick={() => void save()}><Icon name="bookmark" fill={saved ? 'currentColor' : 'none'} /></button></div>
    <Link className="text-link comparison-details" href={`/listings/${item.id}`} aria-label={`View details for ${side}`}>View details<Icon name="arrow" size={14} /></Link>
  </article>;
}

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
    {error && <div className="inline-error" role="alert">{error} Retry the same choice, or use “load another pair” above.</div>}
    <p className="preference-status" role="status" aria-live="polite">{result?.comparison && <>{result.comparison.a.category} &middot; </>}{busy ? 'Loading preferences…' : feedback} {result && `${result.state.interactionCount} comparisons learned.`}</p>
    <div ref={region} tabIndex={0} role="region" aria-label="Compare furniture. Left arrow chooses A, right arrow chooses B, down arrow skips." aria-busy={busy} onKeyDown={e => { if (e.target !== e.currentTarget) return; const choice = e.key === 'ArrowLeft' ? 'selectedA' : e.key === 'ArrowRight' ? 'selectedB' : e.key === 'ArrowDown' ? 'skip' : null; if (choice) { e.preventDefault(); void choose(choice); } }}>
      {!result && busy && <LoadingState label="Finding your next comparison" count={2} />}
      {result?.comparison ? <><div className="preference-pair">{([result.comparison.a, result.comparison.b]).map((item, i) => <ComparisonCard key={`${result.comparison!.id}-${item.id}`} item={item} side={i === 0 ? 'A' : 'B'} busy={busy} saved={saved.includes(item.id)} onPick={() => void choose(i === 0 ? 'selectedA' : 'selectedB')} onSave={async () => { try { await toggleSave(item.id); } catch (e) { setError((e as Error).message); } }} />)}</div><div className="comparison-footer"><button className="button" disabled={busy} onClick={() => void choose('skip')}>Skip both<Icon name="close" size={16} /></button><p>No favorite? Skipping won’t change your preferences.</p></div></> : result && !busy && <EmptyState icon="sparkles" title="No new same-category pairs match your filters." action={<Link className="button primary" href="/">Browse all furniture</Link>}>Compare requires two available listings in the same category. Try another category or budget, or explore the available finds below.</EmptyState>}
    </div>
    <details className="comparison-options"><summary>Filters &amp; another pair</summary><form className="preference-filters" onSubmit={e => { e.preventDefault(); void load(); }}>
      <label>Maximum price<input type="number" min="0" max="10000" value={filters.maxPrice ?? ''} onChange={e => setFilters({ ...filters, maxPrice: e.target.value === '' ? null : Number(e.target.value) })} /></label>
      <label>Category<select aria-label="Category" value={filters.category} onChange={e => setFilters({ ...filters, category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Pickup area<select aria-label="Pickup area" value={filters.area} onChange={e => setFilters({ ...filters, area: e.target.value })}><option value="">Any area</option>{areas.map(a => <option key={a}>{a}</option>)}</select></label>
      <button className="button" disabled={busy}>Apply filters / load another pair</button>
    </form></details>
    {demo && <p className="comparison-preview-note">Preview learning stays in this browser. Sign in for account persistence.</p>}
    {result && <><header className="recommendation-heading"><span className="eyebrow">KEEP EXPLORING</span><h2>Your next finds</h2><p>{result.state.interactionCount ? 'Ranked using your comparisons, with exploration in upcoming pairs.' : 'A varied selection while you get started.'}</p></header><FurnitureGrid listings={result.recommendations} /></>}
  </section>;
}
