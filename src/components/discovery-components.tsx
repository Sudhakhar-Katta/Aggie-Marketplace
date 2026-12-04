"use client";

import { useRef, useState } from 'react';
import Link from 'next/link';
import { priceLabel, type Listing } from '@/lib/domain';
import { FurniturePhoto, Icon } from './ui';
import { displayTitle } from '@/lib/listing-display';
import { useMarketplace } from './marketplace-provider';

export { FurnitureCard } from './furniture-card';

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
