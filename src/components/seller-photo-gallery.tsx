"use client";

import { useEffect, useRef, useState } from "react";
import type { Listing } from "@/lib/domain";
import { FurniturePhoto, Icon } from "./ui";

/** Key by listing ID so an open photo can never carry over to the next find. */
export function SellerPhotoGallery({ listing }: { listing: Listing }) {
  const [photo, setPhoto] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const scrollPosition = useRef(0);

  useEffect(() => {
    if (photo === null) return;
    const viewer = dialog.current;
    viewer?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      viewer?.close();
      document.body.style.overflow = previousOverflow;
      window.scrollTo({ top: scrollPosition.current, behavior: 'instant' });
    };
  }, [photo]);

  if (listing.imageUrls.length < 2) return null;
  function close() {
    dialog.current?.close();
    setPhoto(null);
    trigger.current?.focus({ preventScroll: true });
    window.scrollTo({ top: scrollPosition.current, behavior: 'instant' });
  }

  return <section className="seller-gallery" id="seller-photos" aria-labelledby="seller-photos-heading">
    <header><h2 id="seller-photos-heading">More seller photos</h2><p>Take a closer look at the details and everyday wear.</p></header>
    <div className="seller-photo-grid">{listing.imageUrls.slice(1).map((url, index) => <button className="seller-photo" key={`${index}-${url}`} aria-label={`Enlarge seller photo ${index + 2} of ${listing.title}`} onClick={event => { trigger.current = event.currentTarget; scrollPosition.current = window.scrollY; setPhoto(index + 1); }}>
      <FurniturePhoto src={url} title={`${listing.title}, seller photo ${index + 2}`} /><span>Photo {index + 2} <Icon name="plus" size={16} /></span>
    </button>)}</div>
    {photo !== null && <dialog ref={dialog} className="seller-photo-dialog" aria-label={`Seller photo ${photo + 1} of ${listing.title}`} onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => { if (event.key === 'Tab') { event.preventDefault(); closeButton.current?.focus(); } }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="photo-viewer"><button ref={closeButton} className="button" autoFocus onClick={close} aria-label="Close enlarged photo"><Icon name="close" />Close</button><FurniturePhoto src={listing.imageUrls[photo]} title={`${listing.title}, seller photo ${photo + 1}`} eager /></div>
    </dialog>}
  </section>;
}
