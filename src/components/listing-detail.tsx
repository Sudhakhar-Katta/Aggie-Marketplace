"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { priceLabel } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, ConditionBadge, EmptyState, FurniturePhoto, Icon, Shell } from "./ui";

export function ListingDetail({ id }: { id: string }) {
  const { listings, uid, admin, saved, blocked, toggleSave, startConversation, block, report, deleteListing, notify } = useMarketplace();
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
  return <Shell><div className="page-container"><Link href="/browse" className="breadcrumb"><Icon name="arrow" size={16} />Back to browsing</Link><AccessGate>{listing ? <div className="detail-layout"><div><FurniturePhoto className="detail-photo" src={listing.imageUrls[photo] ?? listing.imageUrls[0]} title={listing.title} eager />{listing.imageUrls.length > 1 && <div className="photo-thumbnails">{listing.imageUrls.map((url, index) => <button key={url} aria-label={`View photo ${index + 1}`} aria-pressed={index === photo} onClick={() => setPhoto(index)}><FurniturePhoto src={url} title={`${listing.title}, photo ${index + 1}`} /></button>)}</div>}</div><div className="detail-copy"><div className="detail-tags"><span className="detail-category">{listing.category}</span>{listing.status !== "available" && <span className={`status-badge is-${listing.status}`}>{listing.status === "reserved" ? "Reserved for a buyer" : "Found a new home"}</span>}</div><h1>{listing.title}</h1>{listing.hidden && <p className="info-note" role="status">{listing.ownerId === uid ? "Hidden while a moderator reviews reports about this listing. Other students can’t see it right now." : "Hidden from students."}{admin && <> <Link className="text-link" href="/admin">Review in moderation</Link></>}</p>}<div className="detail-price-row"><div className={`detail-price${listing.price === 0 ? " is-free" : ""}`}>{priceLabel(listing.price)}</div><ConditionBadge condition={listing.condition} /></div><dl className="detail-facts"><div><dt><Icon name="pin" size={16} />Pickup area</dt><dd>{listing.area}</dd></div><div><dt><Icon name="box" size={16} />Dimensions</dt><dd>{listing.dimensions || "Not provided"}</dd></div></dl><h2>About this piece</h2><p className="detail-description">{listing.description}</p>
    {listing.ownerId === uid ? <div className="detail-actions"><Link className="button primary" href={`/sell?edit=${listing.id}`}>Edit listing</Link><button className="button" disabled={listing.status !== "available"} onClick={() => deleteListing(listing).catch(error => notify(error.message))}>Mark as sold</button></div> : <div className="detail-actions"><button className="button primary" disabled={busy || listing.status !== "available" || blocked.includes(listing.ownerId)} onClick={() => void contact()}><Icon name="message" size={18} />{busy ? "Opening…" : "Message seller"}</button><button className="button" aria-pressed={saved.includes(id)} onClick={() => toggleSave(id).catch(error => notify(error.message))}><Icon name="heart" size={18} fill={saved.includes(id) ? "currentColor" : "none"} />{saved.includes(id) ? "Saved" : "Save"}</button></div>}
    <div className="seller-row"><span className="avatar"><Icon name="user" /></span><div><h3>{listing.ownerName}</h3><p>{id.startsWith("sample-") ? "Sample seller · local preview" : "UC Davis student"}</p></div></div><div className="safety-copy"><Icon name="shield" size={20} /><p><strong>Meet safely.</strong> Keep exact pickup addresses private until you agree on a plan. Meet in a public place when possible. External payments are not verified by this platform.</p></div>
    {listing.ownerId !== uid && <div className="secondary-actions"><button className="text-button" onClick={() => setReportOpen(value => !value)} aria-expanded={reportOpen}>Report listing</button><button className="text-button" onClick={() => block(listing.ownerId).catch(error => notify(error.message))}>{blocked.includes(listing.ownerId) ? "Unblock student" : "Block student"}</button></div>}
    {reportOpen && <form className="report-form" onSubmit={event => { event.preventDefault(); report(id, reason).then(() => { setReportOpen(false); setReason(""); }).catch(error => notify(error.message)); }}><label htmlFor="report-reason">What should a moderator know?</label><textarea id="report-reason" required minLength={10} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} /><button className="button" type="submit">Submit report</button></form>}
  </div></div> : <EmptyState title="This find isn’t here." action={<Link href="/browse" className="button primary">Browse furniture</Link>}>The listing may have been removed, or the link may be incorrect.</EmptyState>}</AccessGate></div></Shell>;
}
