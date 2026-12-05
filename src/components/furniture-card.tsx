"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AI_CONDITION_NOTE, priceLabel, type Listing } from '@/lib/domain';
import { useMarketplace } from './marketplace-provider';
import { listingPhotos } from '@/lib/photos';
import { ConditionBadge, FurniturePhoto } from './ui';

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

function CarouselImage({ src, title, eager, kind }: { src: string; title: string; eager: boolean; kind: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    // Cached images can finish before hydration attaches the load handler.
    const image = frame.current?.querySelector('img');
    if (image?.complete && image.naturalWidth > 0) setLoaded(true);
  }, []);
  return <div ref={frame} className={`furniture-carousel-image is-${kind}${loaded ? ' is-loaded' : ''}`} aria-busy={!loaded} onLoadCapture={() => setLoaded(true)}>
    <FurniturePhoto src={src} title={title} eager={eager} sizes="(max-width: 767px) 90vw, 40vw" />
  </div>;
}

function FurnitureCardContent({ item, side, busy = false, onPick, showSellerPhotos = false, eager = false, className = '' }: FurnitureCardProps) {
  const { saved, toggleSave } = useMarketplace();
  const [photo, setPhoto] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const photoTouch = useRef<{ id: number; x: number; y: number } | null>(null);
  const isSaved = saved.includes(item.id);
  const shots = listingPhotos(item);
  const photos = shots.map(shot => shot.src);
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
        // A tap (the pointer is captured, so the tap zones never get the click): left half back, right half on.
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
          const box = e.currentTarget.getBoundingClientRect();
          setPhoto((currentPhoto + (e.clientX - box.left < box.width / 2 ? -1 : 1) + photos.length) % photos.length);
          return;
        }
        if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
        setPhoto((currentPhoto + (dx < 0 ? 1 : -1) + photos.length) % photos.length);
      }}
      onPointerCancel={() => { photoTouch.current = null; }}
      onLostPointerCapture={() => { photoTouch.current = null; }}>
      {photos.length > 1 && <div className="photo-segments" role="group" aria-label={`Photos${photoSuffix}`} onPointerDown={e => e.stopPropagation()}>
        {shots.map((shot, index) => <button type="button" key={`${index}-${shot.src}`} aria-label={`View photo ${index + 1}${photoSuffix}`} title={shot.kind === 'cleaned' ? 'Cleaned background' : 'Seller photo'} aria-pressed={currentPhoto === index} onClick={() => setPhoto(index)}><span /></button>)}
      </div>}
      {photos.length > 1 ? <CarouselImage key={`${currentPhoto}-${photos[currentPhoto]}`} src={photos[currentPhoto]} kind={shots[currentPhoto].kind} title={`${item.title}, photo ${currentPhoto + 1}`} eager={eager} /> : <div className={`furniture-carousel-image is-loaded is-${shots[0]?.kind ?? 'seller'}`}><FurniturePhoto src={photos[0] ?? '/images/furniture-placeholder.svg'} title={photos.length ? `${item.title}, photo 1` : `${item.title}, photo unavailable`} eager={eager} sizes="(max-width: 767px) 90vw, 40vw" /></div>}
      {shots.some(shot => shot.kind === 'cleaned') && <span className="photo-label">{shots[currentPhoto]?.kind === 'cleaned' ? 'Cleaned background' : 'Seller photo'}</span>}
      <button type="button" className="save-button" onPointerDown={e => e.stopPropagation()} aria-label={`${isSaved ? 'Unsave' : 'Save'} ${side ?? item.title}`} aria-pressed={isSaved} disabled={busy || saving} onClick={() => void save()}>{isSaved ? 'Saved' : 'Save'}</button>
      {photos.length > 1 && <div className="furniture-photo-controls" role="group" aria-label={`Photo navigation${photoSuffix}`}>
        <button type="button" className="photo-prev" aria-label={`Previous photo${photoSuffix}`} onClick={() => setPhoto((currentPhoto - 1 + photos.length) % photos.length)} />
        <span className="sr-only" role="status" aria-label={`Current photo${photoSuffix}`}>{currentPhoto + 1} / {photos.length}</span>
        <button type="button" className="photo-next" aria-label={`Next photo${photoSuffix}`} onClick={() => setPhoto((currentPhoto + 1) % photos.length)} />
      </div>}
    </div>
    <div className="furniture-card-copy">
      <div className="furniture-card-title"><h2>{item.title}</h2><strong>{priceLabel(item.price)}</strong></div>
      <p className="furniture-meta"><ConditionBadge condition={item.condition} /><span className="furniture-location">{item.area}</span><span className="comparison-category">{item.category}</span></p>
      {item.conditionSource && <p className="field-help">{AI_CONDITION_NOTE}</p>}
      <p className="furniture-description">{item.description}</p>
      <p className="furniture-dimensions">{item.dimensions || 'Dimensions not provided'}</p>
      <div className="furniture-card-actions">
        {onPick && <button type="button" className="button primary" disabled={busy || saving} aria-label={`Choose This: ${side ?? item.title}`} onClick={e => { if (e.detail <= 1) onPick(); }}>Choose this</button>}
        <Link className="text-link" href={detailsHref} aria-label={`View details for ${side ?? item.title}`}>View details</Link>
      </div>
      {showSellerPhotos && item.imageUrls.length > 1 && <a href="#seller-photos" className="text-link" onPointerDown={e => e.stopPropagation()} onClick={e => {
        const gallery = document.getElementById('seller-photos');
        if (!gallery) return;
        e.preventDefault();
        window.scrollTo({ top: gallery.getBoundingClientRect().top + window.scrollY - 20, behavior: 'instant' });
      }}>More seller photos ({item.imageUrls.length - 1})</a>}
      {error && <p className="inline-error" role="alert">{error}</p>}
    </div>
  </article>;
}
