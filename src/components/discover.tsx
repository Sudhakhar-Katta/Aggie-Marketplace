"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { defaultFilters, defaultShoppingFilters, filterPriceError, filterListings, priceLabel, type Filters, type ShoppingFilters, type Listing } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { useLaunch } from "./launch";
import { OpensSoon } from "./opens-soon";
import { AccessGate, EmptyState, LoadingState, Shell } from "./ui";
import { PreferenceDiscovery } from "./preference-discovery";
import { FilterSidebar, ShortlistPanel } from "./discovery-components";
import { FurnitureCard } from "./furniture-card";
import { SellerPhotoGallery } from "./seller-photo-gallery";
import { comparisonConstraints } from "@/lib/preferences";
import { onboardingToFilters } from "@/lib/onboarding";
import { SetupFilterChip } from "./setup-filter-chip";

function SwipeFurnitureCard({ listing, busy, onDecide }: { listing: Listing; busy: boolean; onDecide: (save: boolean) => void }) {
  const reduced = useReducedMotion(), x = useMotionValue(0);
  const dragControls = useDragControls();
  const rotate = useTransform(x, [-250, 250], [-3, 3]);
  return <motion.div className="swipe-card-motion" drag={busy ? false : 'x'} dragControls={dragControls} dragListener={false} onPointerDown={event => { if (!busy) dragControls.start(event); }} dragMomentum={false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.3} style={{ x, rotate: reduced ? 0 : rotate, touchAction: 'pan-y' }} onDragEnd={(_, info) => { if (Math.abs(info.offset.x) > Math.abs(info.offset.y) && Math.abs(info.offset.x) > 90) onDecide(info.offset.x > 0); }} initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .15 }}><FurnitureCard item={listing} busy={busy} eager showSellerPhotos /></motion.div>;
}

/** The Skip/Save buttons count as out of reach once they slide under the sticky top bar (72px) plus a little room. */
const STICKY_AT = 96;

/** Before launch (early sellers mode), Discover says when browsing opens instead. */
export function DiscoverPage() {
  const { closed } = useLaunch();
  return closed ? <OpensSoon /> : <DiscoverContent />;
}

function DiscoverContent() {
  const [mode, setMode] = useState<'swipe' | 'compare'>('compare');
  const [mounted, setMounted] = useState(false);
  // Let the provider restore browser preview listings before mounting comparison.
  useEffect(() => { setMounted(true); }, []);
  const { listings, saved, skipped, blocked, uid, preferenceUid, onboarding, toggleSave, skip, unskip, resetSkipped, notify } = useMarketplace();
  const [filters, setFilters] = useState<ShoppingFilters>(() => ({ ...defaultShoppingFilters, ...onboardingToFilters(onboarding) }));
  const seeded = useRef(false);
  useEffect(() => { if (seeded.current || !onboarding) return; seeded.current = true; setFilters(current => ({ ...current, ...onboardingToFilters(onboarding) })); }, [onboarding]);
  const resetSetupFilters = () => { setRestored(null); setFilters(current => ({ ...current, maxPrice: null, area: "", condition: "" })); };
  const [sort, setSort] = useState<Filters['sort']>('recommended');
  const valid = !filterPriceError(filters);
  const comparisonFilters = valid ? comparisonConstraints(filters) : null;
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [last, setLast] = useState<{ id: string; save: boolean; title: string } | null>(null);
  const [restored, setRestored] = useState<string | null>(null);
  const [error, setError] = useState('');
  const deckRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [sticky, setSticky] = useState(false), [scrollVersion, setScrollVersion] = useState(0);
  const visible = listings.filter(item => item.status === 'available' && !blocked.includes(item.ownerId));
  const eligible = visible.filter(item => item.ownerId !== uid);
  // Launch day: nothing from other students to look at, whatever the filters say.
  const nothingListed = !eligible.some(item => !item.hidden);
  // Rank with eligible saved items still present, then remove prior decisions.
  const deck = filterListings(eligible, { ...defaultFilters, ...filters, sort }, saved).filter(item => !saved.includes(item.id) && !skipped.includes(item.id));
  const current = !valid ? undefined : deck.find(item => item.id === restored) ?? deck[0];
  useEffect(() => {
    // Show the sticky Skip/Save once the stage's own buttons have scrolled under the header.
    const update = () => { const buttons = stageRef.current?.querySelector('.swipe-buttons .swipe-action') ?? stageRef.current; setSticky(mode === 'swipe' && !!current && !!buttons && buttons.getBoundingClientRect().bottom < STICKY_AT); };
    window.addEventListener('scroll', update, { passive: true }); update();
    return () => window.removeEventListener('scroll', update);
  }, [mode, current?.id]);
  useLayoutEffect(() => {
    if (!scrollVersion) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    deckRef.current?.focus({ preventScroll: true });
  }, [scrollVersion]);
  async function decide(save: boolean) {
    if (!current || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      if (save) await toggleSave(current.id); else await skip(current.id);
      setLast({ id: current.id, save, title: current.title }); setRestored(null);
      setSticky(false); setScrollVersion(v => v + 1);
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  async function undo() {
    if (!last || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      if (last.save) { if (saved.includes(last.id)) await toggleSave(last.id); }
      else await unskip(last.id);
      setRestored(last.id); setLast(null); notify('Last decision undone.');
      setSticky(false); setScrollVersion(v => v + 1);
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Shell><div className={`page-container mockup-discovery ${mode}-mode`}>
    <header className="discovery-header"><div><h1>{mode === 'compare' ? 'Which would you rather have?' : 'Discover'}</h1><p>{mode === 'compare' ? 'Pick one from each pair, and your picks get sharper.' : current ? `${deck.length} left to look at` : 'Save what you like, skip the rest.'}</p></div><div className="discovery-modes" role="group" aria-label="Discovery mode"><button type="button" className="category-tab" aria-pressed={mode === 'swipe'} onClick={() => setMode('swipe')}>Swipe</button><button type="button" className="category-tab" aria-pressed={mode === 'compare'} onClick={() => setMode('compare')}>Compare</button></div></header>
    <AccessGate>{!mounted ? <LoadingState label="Loading Discover" count={2} /> : <div className="discovery-columns">
      <FilterSidebar filters={filters} update={value => { setRestored(null); setFilters(current => ({ ...current, ...value })); }} reset={() => { setRestored(null); setFilters(defaultShoppingFilters); }} />
      <div className="discovery-content">
        <SetupFilterChip onboarding={onboarding} current={{ maxPrice: filters.maxPrice, area: filters.area, condition: filters.condition }} onReset={resetSetupFilters} />
        {!comparisonFilters ? <EmptyState title="Check your price range">Fix the price range in Filters to continue.</EmptyState> : <div hidden={mode !== 'compare'}><PreferenceDiscovery key={preferenceUid + JSON.stringify(comparisonFilters)} filters={comparisonFilters} onClearFilters={() => { setRestored(null); setFilters(defaultShoppingFilters); }} /></div>}
        <div className="swipe-view" hidden={mode !== 'swipe'}><label className="swipe-sort">Sort by<select aria-label="Sort by" value={sort} onChange={e => setSort(e.target.value as Filters['sort'])}><option value="recommended">Recommended</option><option value="newest">Newest</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></select></label><div ref={deckRef} tabIndex={0} role="region" aria-busy={busy} aria-label="Discover furniture. Left arrow to skip, right arrow to save." onKeyDown={e => { if (e.repeat) return; if ((e.target as HTMLElement).closest('input,textarea,select,button,a,[contenteditable=true]')) return; if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); void decide(e.key === 'ArrowRight'); } }}>
          {current ? <div className="swipe-stage" ref={stageRef}><SwipeFurnitureCard key={current.id} listing={current} busy={busy} onDecide={save => void decide(save)} /><div className="swipe-buttons"><button type="button" className="button swipe-action" disabled={busy} onClick={e => { if (e.detail <= 1) void decide(false); }}>Skip</button><button type="button" className="button primary swipe-action" disabled={busy} onClick={e => { if (e.detail <= 1) void decide(true); }}>Save</button></div></div> : nothingListed ? <EmptyState title="Nothing listed yet." action={<Link href="/sell" className="button primary">Sell an item</Link>}>The marketplace is new. Moving out? Your listing could be the first one students see.</EmptyState> : <EmptyState title="You’ve seen everything here" action={<><button className="button" onClick={() => { setRestored(null); setFilters(defaultShoppingFilters); }}>Reset filters</button><button className="button" disabled={busy} onClick={() => { if (lock.current) return; lock.current = true; setBusy(true); resetSkipped().catch(e => setError(e.message)).finally(() => { lock.current = false; setBusy(false); }); }}>Show skipped pieces again</button></>}>Try different filters, or look at the pieces you skipped again.</EmptyState>}
          <div className="discover-feedback"><span role="status">{last && <>{last.save ? 'Saved' : 'Skipped'} · {last.title}</>}</span>{last && <button className="text-button" disabled={busy} onClick={() => void undo()}>Undo</button>}</div>
          {error && !sticky && <p className="inline-error" role="alert">{error} Try again.</p>}<p className="swipe-instructions">Swipe the card right to save or left to skip, or use the arrow keys.</p>
          {current && <SellerPhotoGallery key={current.id} listing={current} />}
          {current && sticky && <div className="discover-sticky-actions" role="region" aria-label="Listing actions"><div className="sticky-listing"><strong>{current.title}</strong><span>{priceLabel(current.price)}</span></div><div className="discover-controls"><button type="button" className="button" disabled={busy} onClick={e => { if (e.detail <= 1) void decide(false); }}>Skip</button><button type="button" className="button primary" disabled={busy} onClick={e => { if (e.detail <= 1) void decide(true); }}>Save</button></div>{error && <p className="inline-error" role="alert">{error}</p>}</div>}
        </div></div>
      </div><ShortlistPanel />
    </div>}</AccessGate>
  </div></Shell>;
}
