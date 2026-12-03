"use client";

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { priceLabel, type Listing } from '@/lib/domain';
import { FilterControls, type FilterControlsProps } from './filter-controls';
import { FurniturePhoto, Icon } from './ui';
import { displayTitle } from '@/lib/listing-display';
import { useMarketplace } from './marketplace-provider';

export { FurnitureCard } from './furniture-card';

export function FilterSidebar({ filters, update, reset }: Pick<FilterControlsProps, 'filters' | 'update' | 'reset'>) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sidebar.current?.querySelector<HTMLElement>('button')?.focus();
    const resize = () => { if (window.innerWidth > 1100) setOpen(false); };
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); document.body.style.overflow = overflow; previous?.focus(); };
  }, [open]);
  return <><button type="button" className="button discovery-filter-trigger" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(true)}><Icon name="filter" />Filters</button>
    {open && <button className="filter-backdrop" aria-label="Close filters" onClick={() => setOpen(false)} />}
    <aside id={panelId} ref={sidebar} role={open ? 'dialog' : undefined} aria-modal={open ? true : undefined} className={`filters-sidebar discovery-filter ${open ? 'is-open' : ''}`} aria-label="Furniture filters" onKeyDown={e => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key !== 'Tab') return;
      const buttons = sidebar.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input,select');
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }}>
      <FilterControls filters={filters} update={update} reset={reset} showMinimumPrice onClose={() => setOpen(false)} />
      <button className="button close-filters" onClick={() => setOpen(false)}>Show furniture</button>
    </aside></>;
}

export function ShortlistPanel() {
  const { listings, saved, blocked, toggleSave } = useMarketplace();
  const [pending, setPending] = useState<string | null>(null), [error, setError] = useState('');
  const lock = useRef(false);
  const items = saved.slice().reverse().flatMap(id => listings.filter(i => i.id === id && !blocked.includes(i.ownerId)));
  async function remove(id: string) {
    if (lock.current) return;
    lock.current = true; setPending(id); setError('');
    try { await toggleSave(id); } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setPending(null); }
  }
  return <details open className="discovery-shortlist"><summary>Shortlist ({items.length})</summary>{items.length ? <ul>{items.map(item => <li key={item.id}><Link href={`/listings/${item.id}`}><FurniturePhoto src={item.imageUrls[0]} title={displayTitle(item)} /><span>{displayTitle(item)}<strong>{priceLabel(item.price)}</strong></span></Link><button className="text-button" disabled={pending !== null} aria-label={`Remove ${displayTitle(item)} from shortlist`} onClick={() => void remove(item.id)}><Icon name="close" size={16} /></button></li>)}</ul> : <p>Like furniture to save it here.</p>}{error && <p role="alert">{error}</p>}<Link className="text-link" href="/saved">View saved furniture<Icon name="arrow" size={14} /></Link></details>;
}
