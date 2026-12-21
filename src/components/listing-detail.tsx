"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AI_CONDITION_NOTE, groupByDay, priceLabel, type DemoExchange, type Listing } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { listingPhotos } from "@/lib/photos";
import { useLaunch } from "./launch";
import { OpensSoon } from "./opens-soon";
import { AccessGate, ConditionBadge, FurniturePhoto, LoadingState, Shell } from "./ui";
import { BROWSE_RETURN_KEY, type BrowseReturn } from "./browse";

/** A sold demo listing's made-up chat, read-only: nothing here can send a message. */
function ExampleExchange({ exchange }: { exchange: DemoExchange }) {
  const messages = [...exchange.messages].sort((a, b) => a.createdAt - b.createdAt);
  return <section className="demo-exchange" aria-labelledby="example-exchange">
    <h2 id="example-exchange">Example exchange <span className="status-badge">Demo</span></h2>
    <p className="field-help">A made-up conversation between demo users, to show how a pickup gets arranged. It’s read-only.</p>
    <div className="messages">{groupByDay(messages).map(group => <Fragment key={group.label}><p className="day-divider"><span>{group.label}</span></p>{group.items.map((message, index) => <div key={index} className={`message from-${message.from}`}><p>{message.text}</p><small>{message.from === "buyer" ? exchange.buyerName : exchange.sellerName} ({message.from}) · {new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></div>)}</Fragment>)}</div>
  </section>;
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", or a date for anything older than about two months. */
function postedLabel(createdAt: number, now = Date.now()): string {
  const days = Math.floor((now - createdAt) / 86_400_000);
  if (!Number.isFinite(days) || days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `on ${new Date(createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
}

/** Back to the Browse or /saved page this listing was opened from, with its search and filters. */
function useBackLink() {
  const [back, setBack] = useState({ href: "/browse", label: "Back to browsing", history: false });
  useEffect(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(BROWSE_RETURN_KEY) ?? "null") as BrowseReturn | null;
      if (!stored || typeof stored.path !== "string" || !/^\/(browse|saved)(\?|$)/.test(stored.path)) return;
      // Left that page a moment ago, so it's the previous history entry: going back keeps its scroll position too.
      const justLeft = Date.now() - stored.leftAt < 3000 && window.history.length > 1;
      setBack({ href: stored.path, label: stored.path.startsWith("/saved") ? "Back to saved" : "Back to browsing", history: justLeft });
    } catch { /* Storage is unavailable: keep the plain link. */ }
  }, []);
  return back;
}

/** One message with a link back to Browse, under the page's only h1. */
function Missing({ title, children, action }: { title: string; children: React.ReactNode; action: React.ReactNode }) {
  return <div className="empty-state"><h1>{title}</h1><p>{children}</p><div className="empty-actions">{action}</div></div>;
}

export function ListingDetail({ id }: { id: string }) {
  const { demo, member, loading, listings, listingsError, retryListings, fetchListing, uid, admin, saved, blocked, conversations, demoExchanges, toggleSave, startConversation, block, report, deleteListing, notify } = useMarketplace();
  const exchange = demoExchanges.find(item => item.listingId === id);
  const loaded = listings.find(item => item.id === id);
  // Not among the newest 200: read this one listing before saying it isn't here.
  const [fetched, setFetched] = useState<{ id: string; listing: Listing | null; error: boolean } | null>(null);
  const needsFetch = !loaded && !demo && member && !loading;
  const fetchedNow = fetched?.id === id ? fetched : null;
  useEffect(() => {
    if (!needsFetch || fetchedNow) return;
    let active = true;
    fetchListing(id).then(listing => { if (active) setFetched({ id, listing, error: false }); }, () => { if (active) setFetched({ id, listing: null, error: true }); });
    return () => { active = false; };
  }, [needsFetch, fetchedNow, fetchListing, id]);
  const found = loaded ?? fetchedNow?.listing ?? undefined;
  const listing = found && (!found.hidden || found.ownerId === uid || admin) ? found : undefined;
  const fetching = !listing && needsFetch && !fetchedNow;
  const failed = !listing && (fetchedNow?.error || (!!listingsError && !needsFetch));
  const [photo, setPhoto] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reported, setReported] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [confirmSold, setConfirmSold] = useState(false);
  const [soldBusy, setSoldBusy] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (confirmBlock || confirmSold) confirmRef.current?.focus(); }, [confirmBlock, confirmSold]);
  const router = useRouter();
  const back = useBackLink();
  const { closed } = useLaunch();
  async function contact() {
    if (!listing) return; setBusy(true);
    try { const conversation = await startConversation(listing); router.push(`/inbox?conversation=${conversation}`); }
    catch (error) { notify((error as Error).message); }
    finally { setBusy(false); }
  }
  async function markSold() {
    if (!listing || soldBusy) return; setSoldBusy(true);
    try { await deleteListing(listing); setConfirmSold(false); }
    catch (error) { notify((error as Error).message); }
    finally { setSoldBusy(false); }
  }
  async function submitReport() {
    if (reportBusy) return; setReportBusy(true);
    try { await report(id, reason); setReportOpen(false); setReason(""); setReported(true); }
    catch (error) { notify((error as Error).message); }
    finally { setReportBusy(false); }
  }
  async function copyLink() {
    try { await navigator.clipboard.writeText(window.location.href); notify("Link copied."); }
    catch { notify("Couldn’t copy the link. Copy it from the address bar instead."); }
  }
  const photos = listing ? listingPhotos(listing) : [];
  const shown = photos[photo] ?? photos[0];
  const mine = listing?.ownerId === uid;
  const blockedSeller = !!listing && blocked.includes(listing.ownerId);
  // The buyer whose request was accepted can still reach the chat from here.
  const myAccepted = listing?.acceptedConversationId ? conversations.find(item => item.id === listing.acceptedConversationId) : undefined;
  const messageNote = !listing || mine ? null
    : blockedSeller ? "You blocked this student. Unblock them to send a message."
    : listing.status === "reserved" ? (myAccepted ? <>Reserved for you. <Link className="text-link" href={`/inbox?conversation=${myAccepted.id}`}>Open your conversation</Link></> : "Reserved for another buyer.")
    : listing.status === "sold" ? "This piece has sold." : null;
  const backLink = <Link href={back.href} className="breadcrumb" onClick={event => { if (back.history) { event.preventDefault(); router.back(); } }}>{back.label}</Link>;
  // Before launch (early sellers mode), students see only their own listings; moderators see everything.
  if (closed && listing && !mine) return <OpensSoon />;
  return <Shell><div className="page-container listing-page">{backLink}<AccessGate>{listing ? <div className="detail-layout">
    <div className="detail-gallery">
      <div className={`detail-photo-frame is-${shown?.kind ?? "seller"}`}><FurniturePhoto className="detail-photo" src={shown?.src} title={listing.title} eager sizes="(max-width: 767px) 92vw, 50vw" /></div>
      {photos.length > 1 && <div className="photo-thumbnails">{photos.map((item, index) => <button type="button" key={`${index}-${item.src}`} aria-label={`View photo ${index + 1}${item.kind === "cleaned" ? ", cleaned background" : ", seller photo"}`} aria-pressed={index === photo} onClick={() => setPhoto(index)}><span className={`thumb is-${item.kind}`}><FurniturePhoto src={item.src} title={`${listing.title}, photo ${index + 1}`} sizes="120px" /></span><span className="thumb-label">{item.kind === "cleaned" ? "Cleaned" : "Seller photo"}</span></button>)}</div>}
      {photos[0]?.kind === "cleaned" && <p className="field-help">The first photo has its background cleaned. The seller&rsquo;s own photos follow it, uncropped.</p>}
    </div>
    <div className="detail-copy">
      {listing.status !== "available" && <p className={`status-badge is-${listing.status}`}>{listing.status === "reserved" ? "Reserved for a buyer" : "Sold"}</p>}
      <div className="detail-title-row"><h1>{listing.title}</h1><p className={`detail-price${listing.price === 0 ? " is-free" : ""}`}>{priceLabel(listing.price)}</p></div>
      {/* Its own box, so on phones the sticky Message/Save bar stays below the title instead of covering it. */}
      <div className="detail-body">
      {listing.hidden && <p className="info-note" role="status">{mine ? "Hidden while a moderator reviews reports about this listing. Other students can’t see it right now." : "Hidden from students."}{admin && <> <Link className="text-link" href="/admin">Review in moderation</Link></>}</p>}
      <dl className="detail-facts">
        <div><dt>Condition</dt><dd><ConditionBadge condition={listing.condition} />{listing.conditionSource && <small>{AI_CONDITION_NOTE}</small>}</dd></div>
        <div><dt>Pickup</dt><dd>{listing.area}</dd></div>
        {listing.dimensions && <div><dt>Size</dt><dd>{listing.dimensions}</dd></div>}
        <div><dt>Category</dt><dd>{listing.category}</dd></div>
        <div><dt>Seller</dt><dd>{listing.ownerName}{id.startsWith("sample-") || id.startsWith("pixabay-") ? " · sample seller" : " · UC Davis student"}</dd></div>
        {listing.createdAt > 0 && <div><dt>Posted</dt><dd suppressHydrationWarning>{postedLabel(listing.createdAt)}</dd></div>}
      </dl>
      <h2 className="sr-only">About this piece</h2><p className="detail-description">{listing.description}</p>
      {mine ? <>
        <div className="detail-actions"><Link className="button primary" href={`/sell?edit=${listing.id}`}>Edit listing</Link><button type="button" className="button" disabled={listing.status !== "available" || soldBusy || confirmSold} aria-expanded={confirmSold} onClick={() => setConfirmSold(true)}>Mark as sold</button></div>
        {listing.status === "reserved" && <p className="field-help">Reserved: finish or cancel the request in <Link className="text-link" href={listing.acceptedConversationId ? `/inbox?conversation=${listing.acceptedConversationId}` : "/inbox"}>Inbox</Link>.</p>}
        {confirmSold && <div className="inline-confirm" role="group" aria-label="Confirm mark as sold"><p>Mark as sold? This can&rsquo;t be undone.</p><button ref={confirmRef} type="button" className="button primary" disabled={soldBusy} onClick={() => void markSold()}>{soldBusy ? "Marking as sold…" : "Yes, mark as sold"}</button><button type="button" className="text-button" disabled={soldBusy} onClick={() => setConfirmSold(false)}>Cancel</button></div>}
      </> : <>
        <div className="detail-actions"><button type="button" className="button primary" disabled={busy || listing.status !== "available" || blockedSeller} aria-describedby={messageNote ? "message-note" : undefined} onClick={() => void contact()}>{busy ? "Opening…" : `Message ${listing.ownerName}`}</button><button type="button" className="button" aria-pressed={saved.includes(id)} onClick={() => toggleSave(id).catch(error => notify(error.message))}>{saved.includes(id) ? "Saved" : "Save"}</button></div>
        {messageNote && <p className="field-help" id="message-note">{messageNote}</p>}
      </>}
      <p className="safety-copy"><strong>Meet safely.</strong> Keep your exact address private until you agree on a plan, meet somewhere public, and check the piece before you pay. Payments outside the site aren&rsquo;t checked by anyone.</p>
      <div className="secondary-actions"><button type="button" className="text-button" onClick={() => void copyLink()}>Copy link</button>{!mine && <><button type="button" className="text-button" onClick={() => { setReportOpen(value => !value); setReported(false); }} aria-expanded={reportOpen}>Report listing</button><button type="button" className="text-button" aria-expanded={blockedSeller ? undefined : confirmBlock} onClick={() => { if (blockedSeller) block(listing.ownerId).catch(error => notify(error.message)); else setConfirmBlock(true); }}>{blockedSeller ? "Unblock student" : "Block student"}</button></>}</div>
      {!mine && confirmBlock && !blockedSeller && <div className="inline-confirm" role="group" aria-label="Confirm block"><p>Block {listing.ownerName}? You won&rsquo;t see their listings, and neither of you can message the other.</p><button ref={confirmRef} type="button" className="button primary" onClick={() => { setConfirmBlock(false); block(listing.ownerId).catch(error => notify(error.message)); }}>Block</button><button type="button" className="text-button" onClick={() => setConfirmBlock(false)}>Cancel</button></div>}
      {reportOpen && <form className="report-form" onSubmit={event => { event.preventDefault(); void submitReport(); }}><label htmlFor="report-reason">What should a moderator know?</label><textarea id="report-reason" required minLength={10} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} /><button className="button" type="submit" disabled={reportBusy}>{reportBusy ? "Sending…" : "Submit report"}</button></form>}
      {reported && <p className="info-note" role="status">Thanks, moderators will take a look.</p>}
      {exchange && <ExampleExchange exchange={exchange} />}
      </div>
    </div></div>
    : fetching ? <LoadingState label="Loading listing" count={2} />
    : failed ? <Missing title="Couldn’t load this listing." action={<button type="button" className="button primary" onClick={() => { setFetched(null); retryListings(); }}>Try again</button>}>Couldn&rsquo;t load furniture. Check your connection and try again.</Missing>
    : <Missing title="This listing isn’t here." action={<Link href="/browse" className="button primary">Browse furniture</Link>}>It may have been taken down, or the link may be wrong.</Missing>}</AccessGate></div></Shell>;
}
