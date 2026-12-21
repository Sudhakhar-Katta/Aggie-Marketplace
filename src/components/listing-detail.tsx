"use client";
import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AI_CONDITION_NOTE, groupByDay, priceLabel, type DemoExchange } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { listingPhotos } from "@/lib/photos";
import { AccessGate, ConditionBadge, EmptyState, FurniturePhoto, Shell } from "./ui";

/** A sold demo listing's made-up chat, read-only: nothing here can send a message. */
function ExampleExchange({ exchange }: { exchange: DemoExchange }) {
  const messages = [...exchange.messages].sort((a, b) => a.createdAt - b.createdAt);
  return <section className="demo-exchange" aria-labelledby="example-exchange">
    <h2 id="example-exchange">Example exchange <span className="status-badge">Demo</span></h2>
    <p className="field-help">A made-up conversation between demo users, to show how a pickup gets arranged. It’s read-only.</p>
    <div className="messages">{groupByDay(messages).map(group => <Fragment key={group.label}><p className="day-divider"><span>{group.label}</span></p>{group.items.map((message, index) => <div key={index} className={`message from-${message.from}`}><p>{message.text}</p><small>{message.from === "buyer" ? exchange.buyerName : exchange.sellerName} ({message.from}) · {new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></div>)}</Fragment>)}</div>
  </section>;
}

export function ListingDetail({ id }: { id: string }) {
  const { listings, uid, admin, saved, blocked, demoExchanges, toggleSave, startConversation, block, report, deleteListing, notify } = useMarketplace();
  const exchange = demoExchanges.find(item => item.listingId === id);
  const found = listings.find(item => item.id === id);
  const listing = found && (!found.hidden || found.ownerId === uid || admin) ? found : undefined;
  const [photo, setPhoto] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("");
  const router = useRouter();
  async function contact() {
    if (!listing) return; setBusy(true);
    try { const conversation = await startConversation(listing); router.push(`/inbox?conversation=${conversation}`); }
    catch (error) { notify((error as Error).message); }
    finally { setBusy(false); }
  }
  const photos = listing ? listingPhotos(listing) : [];
  const shown = photos[photo] ?? photos[0];
  const mine = listing?.ownerId === uid;
  return <Shell><div className="page-container listing-page"><Link href="/browse" className="breadcrumb">Back to browsing</Link><AccessGate>{listing ? <div className="detail-layout">
    <div className="detail-gallery">
      <div className={`detail-photo-frame is-${shown?.kind ?? "seller"}`}><FurniturePhoto className="detail-photo" src={shown?.src} title={listing.title} eager sizes="(max-width: 767px) 92vw, 50vw" /></div>
      {photos.length > 1 && <div className="photo-thumbnails">{photos.map((item, index) => <button type="button" key={`${index}-${item.src}`} aria-label={`View photo ${index + 1}${item.kind === "cleaned" ? ", cleaned background" : ", seller photo"}`} aria-pressed={index === photo} onClick={() => setPhoto(index)}><span className={`thumb is-${item.kind}`}><FurniturePhoto src={item.src} title={`${listing.title}, photo ${index + 1}`} sizes="120px" /></span><span className="thumb-label">{item.kind === "cleaned" ? "Cleaned" : "Seller photo"}</span></button>)}</div>}
      {photos[0]?.kind === "cleaned" && <p className="field-help">The first photo has its background cleaned. The seller&rsquo;s own photos follow it, uncropped.</p>}
    </div>
    <div className="detail-copy">
      {listing.status !== "available" && <p className={`status-badge is-${listing.status}`}>{listing.status === "reserved" ? "Reserved for a buyer" : "Sold"}</p>}
      <div className="detail-title-row"><h1>{listing.title}</h1><p className={`detail-price${listing.price === 0 ? " is-free" : ""}`}>{priceLabel(listing.price)}</p></div>
      {listing.hidden && <p className="info-note" role="status">{mine ? "Hidden while a moderator reviews reports about this listing. Other students can’t see it right now." : "Hidden from students."}{admin && <> <Link className="text-link" href="/admin">Review in moderation</Link></>}</p>}
      <dl className="detail-facts">
        <div><dt>Condition</dt><dd><ConditionBadge condition={listing.condition} />{listing.conditionSource && <small>{AI_CONDITION_NOTE}</small>}</dd></div>
        <div><dt>Pickup</dt><dd>{listing.area}</dd></div>
        {listing.dimensions && <div><dt>Size</dt><dd>{listing.dimensions}</dd></div>}
        <div><dt>Category</dt><dd>{listing.category}</dd></div>
        <div><dt>Seller</dt><dd>{listing.ownerName}{id.startsWith("sample-") || id.startsWith("pixabay-") ? " · sample seller" : " · UC Davis student"}</dd></div>
      </dl>
      <h2 className="sr-only">About this piece</h2><p className="detail-description">{listing.description}</p>
      {mine ? <div className="detail-actions"><Link className="button primary" href={`/sell?edit=${listing.id}`}>Edit listing</Link><button type="button" className="button" disabled={listing.status !== "available"} onClick={() => deleteListing(listing).catch(error => notify(error.message))}>Mark as sold</button></div>
        : <div className="detail-actions"><button type="button" className="button primary" disabled={busy || listing.status !== "available" || blocked.includes(listing.ownerId)} onClick={() => void contact()}>{busy ? "Opening…" : `Message ${listing.ownerName}`}</button><button type="button" className="button" aria-pressed={saved.includes(id)} onClick={() => toggleSave(id).catch(error => notify(error.message))}>{saved.includes(id) ? "Saved" : "Save"}</button></div>}
      <p className="safety-copy"><strong>Meet safely.</strong> Keep your exact address private until you agree on a plan, meet somewhere public, and check the piece before you pay. Payments outside the site aren&rsquo;t checked by anyone.</p>
      {!mine && <div className="secondary-actions"><button type="button" className="text-button" onClick={() => setReportOpen(value => !value)} aria-expanded={reportOpen}>Report listing</button><button type="button" className="text-button" onClick={() => block(listing.ownerId).catch(error => notify(error.message))}>{blocked.includes(listing.ownerId) ? "Unblock student" : "Block student"}</button></div>}
      {reportOpen && <form className="report-form" onSubmit={event => { event.preventDefault(); report(id, reason).then(() => { setReportOpen(false); setReason(""); }).catch(error => notify(error.message)); }}><label htmlFor="report-reason">What should a moderator know?</label><textarea id="report-reason" required minLength={10} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} /><button className="button" type="submit">Submit report</button></form>}
      {exchange && <ExampleExchange exchange={exchange} />}
    </div></div> : <EmptyState title="This listing isn’t here." action={<Link href="/browse" className="button primary">Browse furniture</Link>}>It may have been taken down, or the link may be wrong.</EmptyState>}</AccessGate></div></Shell>;
}
