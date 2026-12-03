"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AI_CONDITION_NOTE, priceLabel, type Listing } from '@/lib/domain';
import { useMarketplace } from './marketplace-provider';
import { ConditionBadge, FurniturePhoto, Icon } from './ui';
import { displayDescription, displayTitle, isDemoListing } from '@/lib/listing-display';

export interface FurnitureCardProps {
  item: Listing;
  side?: string;
  busy?: boolean;
  onPick?: () => void;
  showSellerPhotos?: boolean;
  eager?: boolean;
  className?: string;
}

/** Listing changes reset photo selection, pending saves and errors for every caller. */
export function FurnitureCard(props: FurnitureCardProps) {
  return <FurnitureCardContent key={props.item.id} {...props} />;
}

function CarouselImage({ src, title, eager }: { src: string; title: string; eager: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    // Cached images can finish before hydration attaches the load handler.
    const image = frame.current?.querySelector('img');
    if (image?.complete && image.naturalWidth > 0) setLoaded(true);
  }, []);
  return <div ref={frame} className={`furniture-carousel-image${loaded ? ' is-loaded' : ''}`} aria-busy={!loaded} onLoadCapture={() => setLoaded(true)}>
    <FurniturePhoto src={src} title={title} eager={eager} />
  </div>;
}

function FurnitureCardContent({ item: stored, side, busy = false, onPick, showSellerPhotos = false, eager = false, className = '' }: FurnitureCardProps) {
  const { saved, toggleSave } = useMarketplace();
  // Display copy only: the demo marking moves from the title/description into a badge.
  const demo = isDemoListing(stored);
  const item = { ...stored, title: displayTitle(stored), description: displayDescription(stored) };
  const [photo, setPhoto] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const photoTouch = useRef<{ id: number; x: number; y: number } | null>(null);
  const isSaved = saved.includes(item.id);
  const photos = item.imageUrls.filter(url => url.trim().length > 0);
  const currentPhoto = Math.min(photo, Math.max(photos.length - 1, 0));
  const photoSuffix = ` for ${side ?? item.title}`;
  const detailsHref = `/listings/${item.id}`;

  async function save() {
    if (busy || lock.current) return;
    lock.current = true;
    setSaving(true);
    setError('');
    try { await toggleSave(item.id); }
    catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setSaving(false); }
  }

  return <article className={['furniture-card', side ? 'preference-card' : '', className].filter(Boolean).join(' ')} aria-label={side ? `Option ${side}: ${item.title}` : item.title}>
    <div className="furniture-card-photo" style={photos.length > 1 ? { touchAction: 'pan-y' } : undefined} onDragStart={e => e.preventDefault()}
      onPointerDown={e => {
        if (photos.length < 2 || e.pointerType !== 'touch') return;
        // Multi-photo touch gestures navigate photos, independently of the swipe deck.
        e.stopPropagation();
        if (!e.isPrimary) return;
        photoTouch.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={e => {
        const start = photoTouch.current;
        if (!start || start.id !== e.pointerId) return;
        photoTouch.current = null;
        e.stopPropagation();
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
        setPhoto((currentPhoto + (dx < 0 ? 1 : -1) + photos.length) % photos.length);
      }}
      onPointerCancel={() => { photoTouch.current = null; }}
      onLostPointerCapture={() => { photoTouch.current = null; }}>
      {photos.length > 1 ? <CarouselImage key={`${currentPhoto}-${photos[currentPhoto]}`} src={photos[currentPhoto]} title={`${item.title}, photo ${currentPhoto + 1}`} eager={eager} /> : <FurniturePhoto src={photos[0] ?? '/images/furniture-placeholder.svg'} title={photos.length ? `${item.title}, photo 1` : `${item.title}, photo unavailable`} eager={eager} />}
      <span className="card-flags"><ConditionBadge condition={item.condition} />{demo && <span className="status-badge is-demo">Demo</span>}</span>
      <button type="button" className="save-button" onPointerDown={e => e.stopPropagation()} aria-label={`${isSaved ? 'Unsave' : 'Save'} ${side ?? item.title}`} aria-pressed={isSaved} disabled={busy || saving} onClick={() => void save()}>
        <Icon name="heart" fill={isSaved ? 'currentColor' : 'none'} />
      </button>
      {photos.length > 1 && <div className="furniture-photo-controls" role="group" aria-label={`Photo navigation${photoSuffix}`} onPointerDown={e => e.stopPropagation()}>
        <button type="button" className="button" aria-label={`Previous photo${photoSuffix}`} onClick={() => setPhoto((currentPhoto - 1 + photos.length) % photos.length)}><Icon name="chevron" size={20} style={{ transform: 'rotate(180deg)' }} /></button>
        <span role="status" aria-label={`Current photo${photoSuffix}`}>{currentPhoto + 1} / {photos.length}</span>
        <button type="button" className="button" aria-label={`Next photo${photoSuffix}`} onClick={() => setPhoto((currentPhoto + 1) % photos.length)}><Icon name="chevron" size={20} /></button>
      </div>}
    </div>
    {photos.length > 1 && <div className="furniture-thumbnails" role="group" aria-label={`Photos${photoSuffix}`} onPointerDown={e => e.stopPropagation()}>
      {photos.map((url, index) => <button type="button" key={`${index}-${url}`} className="button" aria-label={`View photo ${index + 1}${photoSuffix}`} aria-pressed={currentPhoto === index} onClick={() => setPhoto(index)}>
        <FurniturePhoto src={url} title={`${item.title}, thumbnail ${index + 1}`} />
      </button>)}
    </div>}
    <div className="furniture-card-copy">
      <div className="furniture-card-title"><h2>{item.title}</h2><strong>{priceLabel(item.price)}</strong></div>
      {/* The same three facts on every card, so a pair lines up: category and area, size, and an AI marker when the condition is Claude's estimate. */}
      <p className="furniture-facts"><span className="comparison-category">{item.category}</span><span className="furniture-location"><Icon name="pin" size={14} />{item.area}</span></p>
      <p className="furniture-size">{item.dimensions || 'Dimensions not provided'}{item.conditionSource && <span className="ai-mark" title={AI_CONDITION_NOTE}><span aria-hidden="true">AI estimate</span><span className="sr-only">{AI_CONDITION_NOTE}</span></span>}</p>
      {/* Compare shows only the facts; the single Swipe card has room for the description. */}
      {!side && <p className="furniture-description">{item.description}</p>}
      <div className="furniture-card-actions">
        {onPick && <button type="button" className="button primary" disabled={busy || saving} aria-label={`Choose This: ${side ?? item.title}`} onClick={e => { if (e.detail <= 1) onPick(); }}>Choose this</button>}
        <Link className="text-link" href={detailsHref} aria-label={`View details for ${side ?? item.title}`}>View details<Icon name="arrow" size={14} /></Link>
      </div>
      {showSellerPhotos && photos.length > 1 && <a href="#seller-photos" className="text-link" onPointerDown={e => e.stopPropagation()} onClick={e => {
        const gallery = document.getElementById('seller-photos');
        if (!gallery) return;
        e.preventDefault();
        window.scrollTo({ top: gallery.getBoundingClientRect().top + window.scrollY - 20, behavior: 'instant' });
      }}>More seller photos ({photos.length - 1})<Icon name="arrow" size={14} /></a>}
      {error && <p className="inline-error" role="alert">{error}</p>}
    </div>
  </article>;
}
