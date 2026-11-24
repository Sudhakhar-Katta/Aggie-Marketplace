"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { conditions, priceLabel, type Listing } from '@/lib/domain';
import { noConstraints, type Constraints } from '@/lib/preferences';
import { FurniturePhoto, Icon } from './ui';
import { useMarketplace } from './marketplace-provider';

const categoryPaths: Record<string, string> = {
  Beds: 'M3 21V7m18 14V7M3 11h18v7H3m3-7V8h5v3m2 0V8h5v3',
  Lighting: 'M6 11h12l-3-8H9l-3 8m6 0v10m-4 0h8',
  'Desks & tables': 'M3 8h18v4H3V8m2 4v9m14-9v9m-5-9v5h5',
  Storage: 'M5 3h14v18H5V3m0 6h14M5 15h14m-8-9h2m-2 6h2m-2 6h2',
};

export function FurnitureCard({ item, side, busy = false, onPick }: { item: Listing; side?: string; busy?: boolean; onPick?: () => void }) {
  const { saved, toggleSave } = useMarketplace();
  const [photo, setPhoto] = useState(0), [error, setError] = useState(''), [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const isSaved = saved.includes(item.id);
  async function save() {
    if (lock.current) return;
    lock.current = true; setSaving(true); setError('');
    try { await toggleSave(item.id); } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setSaving(false); }
  }
  return <article className={`furniture-card ${side ? 'preference-card' : ''}`} aria-label={side ? `Option ${side}: ${item.title}` : item.title}>
    <div className="furniture-card-photo" onDragStart={e => e.preventDefault()}>
      <FurniturePhoto src={item.imageUrls[photo] ?? item.imageUrls[0]} title={`${item.title}, photo ${photo + 1}`} eager />
      <span className="condition-badge">{item.condition}</span>
      <button className="save-button" onPointerDown={e => e.stopPropagation()} aria-label={side ? `${isSaved ? 'Unsave' : 'Save'} ${side}` : `${isSaved ? 'Unsave' : 'Save'} ${item.title}`} aria-pressed={isSaved} disabled={busy || saving} onClick={() => void save()}><Icon name="heart" fill={isSaved ? 'currentColor' : 'none'} /></button>
      {item.imageUrls.length > 1 && <div className="furniture-photo-controls" onPointerDown={e => e.stopPropagation()}><button className="button" aria-label={`Previous photo${side ? ` for ${side}` : ''}`} onClick={() => setPhoto(p => (p - 1 + item.imageUrls.length) % item.imageUrls.length)}>‹</button><span role="status" aria-label={`Current photo${side ? ` for ${side}` : ''}`}>{photo + 1} / {item.imageUrls.length}</span><button className="button" aria-label={`Next photo${side ? ` for ${side}` : ''}`} onClick={() => setPhoto(p => (p + 1) % item.imageUrls.length)}>›</button></div>}
    </div>
    {item.imageUrls.length > 1 && <div className="furniture-thumbnails" role="group" aria-label={`Photos${side ? ` for ${side}` : ''}`} onPointerDown={e => e.stopPropagation()}>{item.imageUrls.map((url, index) => <button key={`${index}-${url}`} className="button" aria-label={`View photo ${index + 1}${side ? ` for ${side}` : ''}`} aria-pressed={photo === index} onClick={() => setPhoto(index)}><FurniturePhoto src={url} title={`${item.title}, thumbnail ${index + 1}`} /></button>)}</div>}
    <div className="furniture-card-copy"><div className="furniture-card-title"><h2>{item.title}</h2><strong>{priceLabel(item.price)}</strong></div>
      <p className="comparison-category">{item.category}</p><p className="furniture-location"><Icon name="pin" size={14} />{item.area}</p><p>{item.dimensions || 'Dimensions not provided'}</p><p className="furniture-description">{item.description}</p>
      <div className="furniture-card-actions">{onPick && <button className="button primary" disabled={busy} aria-label={`Choose This: ${side}`} onClick={e => { if (e.detail <= 1) onPick(); }}>Choose this</button>}<Link className="text-link" href={`/listings/${item.id}`} aria-label={side ? `View details for ${side}` : `View details for ${item.title}`}>View details<Icon name="arrow" size={14} /></Link></div>
      {!onPick && item.imageUrls.length > 1 && <a href="#seller-photos" className="text-link" onPointerDown={e => e.stopPropagation()} onClick={e => { e.preventDefault(); const gallery = document.getElementById('seller-photos'); if (gallery) window.scrollTo({ top: gallery.getBoundingClientRect().top + window.scrollY - 20, behavior: 'instant' }); }}>More seller photos ({item.imageUrls.length - 1})<Icon name="arrow" size={14} /></a>}
      {error && <p className="inline-error" role="alert">{error}</p>}
    </div>
  </article>;
}

export function FilterSidebar({ value, onChange }: { value: Constraints; onChange: (value: Constraints) => void }) {
  const [open, setOpen] = useState(false);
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
  const invalid = value.minPrice != null && value.maxPrice !== null && value.minPrice > value.maxPrice;
  const categoryOptions = [['All Furniture', 'All furniture'], ['Beds', 'Beds'], ['Lamps', 'Lighting'], ['Tables & Desks', 'Desks & tables'], ['Storage', 'Storage'], ['Seating (Sofas & Chairs)', 'Seating']];
  return <><button className="button discovery-filter-trigger" aria-expanded={open} onClick={() => setOpen(true)}><Icon name="filter" />Filters</button>
    {open && <button className="filter-backdrop" aria-label="Close filters" onClick={() => setOpen(false)} />}
    <aside ref={sidebar} role={open ? 'dialog' : undefined} aria-modal={open ? true : undefined} className={`discovery-filter ${open ? 'is-open' : ''}`} aria-label="Furniture filters" onKeyDown={e => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key !== 'Tab') return;
      const buttons = sidebar.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input');
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }}>
      <header><h2>Filters</h2><button className="text-button" onClick={() => onChange({ ...noConstraints })}>Reset</button><button className="button close-filters" aria-label="Close filters" onClick={() => setOpen(false)}><Icon name="close" /></button></header>
      <fieldset><legend>Category</legend>{categoryOptions.map(([label, category]) => <button className="button category-choice" key={category} aria-pressed={value.category === category} onClick={() => onChange({ ...value, category })}>{categoryPaths[category] ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={categoryPaths[category]} /></svg> : <Icon name="sofa" size={18} />}{label}</button>)}<p className="filter-note">Sofas and chairs share the existing Seating category.</p></fieldset>
      <fieldset><legend>Price range</legend><div className="price-range"><label>Min ($)<input type="number" min="0" max="10000" value={value.minPrice ?? ''} onChange={e => onChange({ ...value, minPrice: e.target.value === '' ? null : Number(e.target.value) })} /></label><label>Max ($)<input type="number" min="0" max="10000" value={value.maxPrice ?? ''} onChange={e => onChange({ ...value, maxPrice: e.target.value === '' ? null : Number(e.target.value) })} /></label></div>{invalid && <p role="alert" className="inline-error">Minimum must be at most maximum.</p>}</fieldset>
      <fieldset><legend>Condition</legend>{conditions.map(condition => <label className="condition-choice" key={condition}><input type="checkbox" checked={value.conditions?.includes(condition) ?? false} onChange={e => onChange({ ...value, conditions: e.target.checked ? [...(value.conditions ?? []), condition] : value.conditions?.filter(c => c !== condition) })} />{condition === 'Like new' ? 'Like New' : condition}</label>)}</fieldset>
      <fieldset><legend>Pickup Location</legend><p className="filter-location">Davis, California</p><div className="location-compass">{[['On Campus', 'On campus', 'campus'], ['North Davis', 'North Davis', 'north'], ['West Davis', 'West Davis', 'west'], ['Central Davis', 'Central Davis', 'central'], ['East Davis', '', 'east'], ['South Davis', 'South Davis', 'south']].map(([label, area, position]) => <button key={position} className={`button location-${position}`} disabled={position === 'east'} title={position === 'east' ? 'East Davis is unavailable in the listing location schema.' : label} aria-label={label} aria-pressed={!!area && value.area === area} onClick={() => onChange({ ...value, area: value.area === area ? '' : area })}>{position === 'campus' ? label : label[0]}</button>)}</div><p className="filter-note">East Davis is not supported by current listing locations.</p></fieldset>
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
  return <details open className="discovery-shortlist"><summary>Shortlist ({items.length})</summary>{items.length ? <ul>{items.map(item => <li key={item.id}><Link href={`/listings/${item.id}`}><FurniturePhoto src={item.imageUrls[0]} title={item.title} /><span>{item.title}<strong>{priceLabel(item.price)}</strong></span></Link><button className="text-button" disabled={pending !== null} aria-label={`Remove ${item.title} from shortlist`} onClick={() => void remove(item.id)}><Icon name="close" size={16} /></button></li>)}</ul> : <p>Like furniture to save it here.</p>}{error && <p role="alert">{error}</p>}<Link className="text-link" href="/saved">View saved furniture<Icon name="arrow" size={14} /></Link></details>;
}
