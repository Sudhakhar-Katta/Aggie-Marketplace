"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { defaultFilters, filterListings, priceLabel } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, EmptyState, FurniturePhoto, Icon, Shell } from "./ui";

export function DiscoverPage() {
  const { listings, saved, skipped, blocked, uid, toggleSave, skip, resetSkipped, notify } = useMarketplace();
  const [busy, setBusy] = useState(false);
  const [visited, setVisited] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");
  const deckRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-250, 250], [-12, 12]);
  const saveOpacity = useTransform(x, [20, 100], [0, 1]);
  const skipOpacity = useTransform(x, [-100, -20], [1, 0]);
  const deck = filterListings(listings.filter(item => item.ownerId !== uid && !blocked.includes(item.ownerId) && !skipped.includes(item.id) && !saved.includes(item.id) && !visited.includes(item.id)), defaultFilters, saved);
  const current = deck[0];
  async function decide(save: boolean) {
    if (!current || busy) return;
    setBusy(true);
    try {
      if (save) await toggleSave(current.id); else await skip(current.id);
      setVisited(values => [...values, current.id]);
      setFeedback(`${current.title} ${save ? "saved" : "skipped"}.`);
      x.set(0);
      deckRef.current?.focus();
    } catch (error) { notify((error as Error).message); x.set(0); }
    finally { setBusy(false); }
  }
  useEffect(() => { x.set(0); }, [current?.id, x]);
  return <Shell><div className="page-container"><header className="page-heading"><span className="eyebrow">A LITTLE SERENDIPITY</span><h1>Find your next favorite.</h1><p>One good find at a time. Save what feels like you.</p></header><AccessGate><div className="discover-layout" ref={deckRef} tabIndex={0} role="region" aria-label="Discover furniture. Left arrow to skip, right arrow to save." onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); void decide(event.key === "ArrowRight"); } }}>
    <p className="discover-instructions">Swipe left to skip · Swipe right to save · Or use the buttons below</p>
    <span className="sr-only" role="status">{feedback}</span>
    {current ? <><motion.article key={current.id} className="discover-card" drag={busy ? false : "x"} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.65} style={{ x, rotate: reduceMotion ? 0 : rotate }} onDragEnd={(_, info) => { if (info.offset.x > 90) void decide(true); else if (info.offset.x < -90) void decide(false); }} initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
      <motion.span className="discover-label save" style={{ opacity: saveOpacity }} aria-hidden="true">SAVE</motion.span><motion.span className="discover-label skip" style={{ opacity: skipOpacity }} aria-hidden="true">SKIP</motion.span>
      <FurniturePhoto src={current.imageUrls[0]} title={current.title} eager /><div className="discover-card-copy"><div className="detail-price">{priceLabel(current.price)}</div><h2>{current.title}</h2><div className="discover-meta"><span>{current.condition}</span><span>·</span><span>{current.area}</span></div><p className="field-help">{current.dimensions}</p><Link className="text-link" href={`/listings/${current.id}`}>View item details<Icon name="arrow" size={18} /></Link></div>
    </motion.article><div className="discover-controls"><button className="button" disabled={busy} onClick={() => void decide(false)}><Icon name="close" />Skip</button><button className="button primary" disabled={busy} onClick={() => void decide(true)}><Icon name="heart" />Save</button></div><p className="discover-instructions">{deck.length} finds in your stack. Recommendations adapt to your saved categories.</p></> : <EmptyState icon="sparkles" title="You’re all caught up." action={<><button className="button primary" onClick={() => { resetSkipped().then(() => setVisited([])).catch(error => notify(error.message)); }}>Revisit skipped finds</button><Link href="/" className="text-link">Back to browsing<Icon name="arrow" size={18} /></Link></>}>New favorites take a little time. Browse all furniture or revisit the items you skipped.</EmptyState>}
  </div></AccessGate></div></Shell>;
}
