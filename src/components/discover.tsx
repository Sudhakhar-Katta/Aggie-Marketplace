"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { categories, conditions, defaultFilters, filterListings, priceLabel, type Filters, type Listing } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, EmptyState, FurniturePhoto, Icon, Shell } from "./ui";
import { PreferenceDiscovery } from "./preference-discovery";
import { SellerPhotoGallery } from "./seller-photo-gallery";

function DecisionButtons({ busy, onDecide }: { busy: boolean; onDecide: (save: boolean) => void }) {
  return <><button className="button discover-pass" disabled={busy} onClick={() => onDecide(false)}><Icon name="close" />Pass</button><button className="button discover-save" disabled={busy} onClick={() => onDecide(true)}><Icon name="bookmark" />Save</button></>;
}

function SwipeFurnitureCard({ listing, busy, onDecide }: { listing: Listing; busy: boolean; onDecide: (save: boolean) => void }) {
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-250, 250], [-6, 6]);
  const saveOpacity = useTransform(x, [20, 100], [0, 1]);
  const skipOpacity = useTransform(x, [-100, -20], [1, 0]);
  return <motion.article className="discover-card" drag={busy ? false : "x"} dragMomentum={false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.65} style={{ x, rotate: reduceMotion ? 0 : rotate }} onDragEnd={(_, info) => { if (Math.abs(info.offset.x) <= Math.abs(info.offset.y)) return; if (info.offset.x > 90) onDecide(true); else if (info.offset.x < -90) onDecide(false); }} initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
    <motion.span className="discover-label save" style={{ opacity: saveOpacity }} aria-hidden="true">SAVE</motion.span><motion.span className="discover-label skip" style={{ opacity: skipOpacity }} aria-hidden="true">PASS</motion.span>
    <div className="discover-main-photo"><FurniturePhoto src={listing.imageUrls[0]} title={listing.title} eager />{listing.imageUrls.length > 1 && <a className="seller-photos-jump" href="#seller-photos" onPointerDown={event => event.stopPropagation()} onClick={event => { event.preventDefault(); const gallery = document.getElementById('seller-photos'); if (gallery) window.scrollTo({ top: gallery.getBoundingClientRect().top + window.scrollY - 20, behavior: reduceMotion ? 'instant' : 'smooth' }); }}>More seller photos ({listing.imageUrls.length - 1})<Icon name="arrow" size={16} /></a>}</div>
    <div className="discover-card-copy"><span className="eyebrow">A FIND FOR YOUR SPACE</span><h2>{listing.title}</h2><div className="detail-price">{priceLabel(listing.price)}</div>
      <dl className="discover-facts"><div><dt>Pickup area</dt><dd>{listing.area}</dd></div><div><dt>Condition</dt><dd>{listing.condition}</dd></div><div><dt>Category</dt><dd>{listing.category}</dd></div>{listing.dimensions && <div><dt>Dimensions</dt><dd>{listing.dimensions}</dd></div>}</dl>
      <p className="discover-description">{listing.description}</p><Link className="text-link" href={`/listings/${listing.id}`}>View item details<Icon name="arrow" size={18} /></Link>
    </div>
  </motion.article>;
}

export function DiscoverPage() {
  const [mode, setMode] = useState<'swipe' | 'compare'>('swipe');
  const { listings, saved, skipped, blocked, uid, toggleSave, skip, unskip, resetSkipped, notify } = useMarketplace();
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [last, setLast] = useState<{ id: string; save: boolean; title: string } | null>(null);
  const [restored, setRestored] = useState<string | null>(null);
  const [error, setError] = useState('');
  const deckRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const [sticky, setSticky] = useState(false);
  const [scrollVersion, setScrollVersion] = useState(0);
  const visible = listings.filter(item => item.status === 'available' && !blocked.includes(item.ownerId));
  const eligible = visible.filter(item => item.ownerId !== uid);
  // Rank with eligible saved items still present, then remove prior decisions.
  const deck = filterListings(eligible, filters, saved).filter(item => !saved.includes(item.id) && !skipped.includes(item.id));
  const current = deck.find(item => item.id === restored) ?? deck[0];
  const shortlist = saved.slice().reverse().flatMap(id => visible.filter(item => item.id === id));
  const pickupAreas = [...new Set(eligible.map(item => item.area))].sort();
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || mode !== 'swipe' || !current) { setSticky(false); return; }
    let frame = 0;
    const update = () => { frame = 0; setSticky(controls.getBoundingClientRect().bottom <= 0); };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    // Scroll events also cover instant jumps past the controls on narrow screens.
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); };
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
      setSticky(false);
      setScrollVersion(version => version + 1);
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
      setSticky(false);
      setScrollVersion(version => version + 1);
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Shell><div className={`page-container discover-page ${mode === 'compare' ? 'compare-mode' : ''}`}><header className="discover-heading"><div><span className="eyebrow">A LITTLE SERENDIPITY</span><h1>{mode === 'swipe' ? 'Discover Furniture' : 'Which would you rather have?'}</h1><p>One good find at a time. Save what feels like you.</p></div><div className="discover-modes" aria-label="Discovery mode"><button className="button" aria-pressed={mode === 'swipe'} onClick={() => setMode('swipe')}>Swipe</button><button className="button" aria-pressed={mode === 'compare'} onClick={() => setMode('compare')}>Compare</button></div></header>
    <AccessGate>{mode === 'compare' ? <PreferenceDiscovery key={uid} /> : <>
      <form className="discover-filters" onSubmit={e => e.preventDefault()}>
        <label>Category<select aria-label="Category" value={filters.category} onChange={e => setFilters({ ...filters, category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Max price ($)<input aria-label="Max price ($)" type="number" min="0" max="10000" placeholder="Any budget" value={filters.maxPrice ?? ''} onChange={e => setFilters({ ...filters, maxPrice: e.target.value === '' ? null : Number(e.target.value) })} /></label>
        <label>Condition<select aria-label="Condition" value={filters.condition} onChange={e => setFilters({ ...filters, condition: e.target.value })}><option value="">Any condition</option>{conditions.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Pickup area<select aria-label="Pickup area" value={filters.area} onChange={e => setFilters({ ...filters, area: e.target.value })}><option value="">Any area</option>{pickupAreas.map(a => <option key={a}>{a}</option>)}</select></label>
        <label className="discover-sort">Sort by<select aria-label="Sort by" value={filters.sort} onChange={e => { setRestored(null); setFilters({ ...filters, sort: e.target.value as Filters['sort'] }); }}><option value="recommended">Recommended</option><option value="newest">Newest</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></select></label>
      </form>
      <div className="discover-workspace"><div className="discover-layout" ref={deckRef} tabIndex={0} role="region" aria-busy={busy} aria-label="Discover furniture. Left arrow to pass, right arrow to save." onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); void decide(e.key === 'ArrowRight'); } }}>
        <div className="discover-deck-heading"><span>{deck.length} finds in your stack</span><span>Find a place for something good.</span></div>
        {current ? <><SwipeFurnitureCard key={current.id} listing={current} busy={busy} onDecide={save => void decide(save)} /><div className="discover-controls" ref={controlsRef}><DecisionButtons busy={busy} onDecide={save => void decide(save)} /></div></> : <EmptyState icon="sparkles" title="You're all caught up." action={<><button className="button" disabled={busy} onClick={() => { if (lock.current) return; lock.current = true; setBusy(true); resetSkipped().then(() => { setLast(null); setRestored(null); }).catch(e => setError(e.message)).finally(() => { lock.current = false; setBusy(false); }); }}>Revisit passed finds</button><button className="button" onClick={() => setFilters(defaultFilters)}>Clear filters</button></>}>Try another filter or revisit furniture you passed.</EmptyState>}
        <div className="discover-feedback"><span role="status">{last && <>{last.save ? 'Saved' : 'Passed'} &middot;<span className="sr-only"> {last.title}.</span></>}</span>{last && <button className="text-button" disabled={busy} onClick={() => void undo()}>Undo</button>}</div>
        {error && !sticky && <p className="inline-error" role="alert">{error}</p>}
        <p className="discover-instructions">Drag or use left arrow to pass / right arrow to save when the deck has focus</p>
        {current && <SellerPhotoGallery key={current.id} listing={current} />}
        {current && sticky && <div className="discover-sticky-actions" role="region" aria-label="Listing actions"><div className="sticky-listing"><strong>{current.title}</strong><span>{priceLabel(current.price)}</span></div><div className="discover-controls"><DecisionButtons busy={busy} onDecide={save => void decide(save)} /></div>{error && <p className="inline-error" role="alert">{error}</p>}</div>}
      </div><aside className="discover-shortlist" aria-label="Your shortlist"><header><h2>Your shortlist</h2><span className="count" aria-label={`${shortlist.length} saved listings`}>{shortlist.length}</span></header><p>A few favorites for your next chapter.</p>
        {shortlist.length ? <ul>{shortlist.slice(0, 3).map(item => <li key={item.id}><Link href={`/listings/${item.id}`}><FurniturePhoto src={item.imageUrls[0]} title={item.title} /><div><h3>{item.title}</h3><strong>{priceLabel(item.price)}</strong></div></Link></li>)}</ul> : <div className="shortlist-empty"><Icon name="heart" size={28} /><h3>Room for your favorites.</h3><p>Save a find and it will be waiting here.</p></div>}
        <Link className="text-link" href="/saved">View saved<Icon name="arrow" size={18} /></Link>
      </aside></div>
    </>}</AccessGate></div></Shell>;
}
