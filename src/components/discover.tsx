"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { defaultFilters, filterListings, priceLabel, type Listing } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, EmptyState, FurniturePhoto, Icon, Shell } from "./ui";
import { BrowsePage } from './browse';
import { PreferenceDiscovery } from './preference-discovery';

// Keep drag motion values local to each keyed card so a retiring spring cannot move the next listing.
function SwipeFurnitureCard({ listing, busy, onDecide }: { listing: Listing; busy: boolean; onDecide: (save: boolean) => void }) {
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-250, 250], [-12, 12]);
  const saveOpacity = useTransform(x, [20, 100], [0, 1]);
  const skipOpacity = useTransform(x, [-100, -20], [1, 0]);
  return <motion.article key={listing.id} className="discover-card" drag={busy ? false : "x"} dragMomentum={false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.65} style={{ x, rotate: reduceMotion ? 0 : rotate }} onDragEnd={(_, info) => { if (info.offset.x > 90) onDecide(true); else if (info.offset.x < -90) onDecide(false); }} initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
      <motion.span className="discover-label save" style={{ opacity: saveOpacity }} aria-hidden="true">SAVE</motion.span><motion.span className="discover-label skip" style={{ opacity: skipOpacity }} aria-hidden="true">SKIP</motion.span>
      <FurniturePhoto src={listing.imageUrls[0]} title={listing.title} eager /><div className="discover-card-copy"><div className="detail-price">{priceLabel(listing.price)}</div><h2>{listing.title}</h2><div className="discover-meta"><span>{listing.condition}</span><span>·</span><span>{listing.area}</span></div><p className="field-help">{listing.dimensions}</p><Link className="text-link" href={`/listings/${listing.id}`}>View item details<Icon name="arrow" size={18} /></Link></div>
    </motion.article>;
}

export function DiscoverPage() {
  const [mode, setMode] = useState<'swipe' | 'compare' | 'browse'>('swipe');
  const { listings, saved, skipped, blocked, uid, toggleSave, skip, resetSkipped, notify } = useMarketplace();
  const [busy, setBusy] = useState(false);
  const [visited, setVisited] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");
  const deckRef = useRef<HTMLDivElement>(null);
  const deck = filterListings(listings.filter(item => item.ownerId !== uid && !blocked.includes(item.ownerId) && !skipped.includes(item.id) && !saved.includes(item.id) && !visited.includes(item.id)), defaultFilters, saved);
  const current = deck[0];
  async function decide(save: boolean) {
    if (!current || busy) return;
    setBusy(true);
    try {
      if (save) await toggleSave(current.id); else await skip(current.id);
      setVisited(values => [...values, current.id]);
      setFeedback(`${current.title} ${save ? "saved" : "skipped"}.`);
      deckRef.current?.focus({ preventScroll: true });
    } catch (error) { notify((error as Error).message); }
    finally { setBusy(false); }
  }
  return <Shell><div className="page-container"><header className="page-heading"><span className="eyebrow">A LITTLE SERENDIPITY</span><h1>Find your next favorite.</h1><p>One good find at a time. Save what feels like you.</p></header><AccessGate><div className="discover-modes" aria-label="Discovery mode"><button className="button" aria-pressed={mode === 'browse'} onClick={() => setMode('browse')}>Browse furniture</button><button className="button" aria-pressed={mode === 'swipe'} onClick={() => setMode('swipe')}>Swipe finds</button><button className="button" aria-pressed={mode === 'compare'} onClick={() => setMode('compare')}>Compare &amp; learn</button></div>{mode === 'browse' ? <BrowsePage embedded /> : mode === 'compare' ? <PreferenceDiscovery key={uid} /> : <div className="discover-layout" ref={deckRef} tabIndex={0} role="region" aria-label="Discover furniture. Left arrow to skip, right arrow to save." onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); void decide(event.key === "ArrowRight"); } }}>
    <p className="discover-instructions">Swipe left to skip · Swipe right to save · Or use the buttons below</p>
    <span className="sr-only" role="status">{feedback}</span>
    {current ? <><SwipeFurnitureCard key={current.id} listing={current} busy={busy} onDecide={save => void decide(save)} /><div className="discover-controls"><button className="button" disabled={busy} onClick={() => void decide(false)}><Icon name="close" />Skip</button><button className="button primary" disabled={busy} onClick={() => void decide(true)}><Icon name="heart" />Save</button></div><p className="discover-instructions">{deck.length} finds in your stack. Recommendations adapt to your saved categories.</p></> : <EmptyState icon="sparkles" title="You’re all caught up." action={<><button className="button primary" onClick={() => { resetSkipped().then(() => setVisited([])).catch(error => notify(error.message)); }}>Revisit skipped finds</button><Link href="/" className="text-link">Back to browsing<Icon name="arrow" size={18} /></Link></>}>New favorites take a little time. Browse all furniture or revisit the items you skipped.</EmptyState>}
  </div>}</AccessGate></div></Shell>;
}
