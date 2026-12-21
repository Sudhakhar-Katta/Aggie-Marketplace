"use client";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { groupByDay, isUnread, priceLabel, previewText, quickReplies, shortTime, sortConversations, type Conversation, type Message, type RequestStatus } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { PurchaseConfirmation } from "./purchase-confirmation";
import { TrustFeedback } from "./trust-feedback";
import { AccessGate, EmptyState, LoadingState, Shell, TilePhoto } from "./ui";
import { useUrlParams } from "./url-params";

const DRAFT_PREFIX = "aggie-chat-draft-";
function readDraft(key: string) { try { return sessionStorage.getItem(key) ?? ""; } catch { return ""; } }
function writeDraft(key: string, text: string) { try { if (text) sessionStorage.setItem(key, text); else sessionStorage.removeItem(key); } catch { /* storage off: drafts just aren't kept */ } }

/** Whether the browser thinks it has a connection (updates on the online/offline events). */
function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update(); window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  return online;
}

/** True on phone widths (matches the 767px breakpoint in globals.css); null until the browser has said. */
function usePhone() {
  const [phone, setPhone] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setPhone(query.matches);
    update(); query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

/** Puts the unread count in the tab title, e.g. "(2) Inbox | Aggie Marketplace", and takes it off on leaving. */
const COUNT_PREFIX = /^\(\d+\) /;
function useUnreadTitle(unread: number) {
  useEffect(() => {
    const base = document.title.replace(COUNT_PREFIX, "");
    document.title = unread > 0 ? `(${unread}) ${base}` : base;
  }, [unread]);
  useEffect(() => () => { document.title = document.title.replace(COUNT_PREFIX, ""); }, []);
}

const NEAR_BOTTOM_PX = 80;

function Chat({ conversation }: { conversation: Conversation }) {
  const { uid, demo, blocked, listings, transitionRequest, confirmPurchase, recordTrust, block, notify, sendMessage, markRead } = useMarketplace();
  const [messages, setMessages] = useState<Message[]>([]);
  // Unsent text is kept in this tab (sessionStorage, per student and chat), so it survives a sign-in that ends mid-message.
  const draftKey = `${DRAFT_PREFIX}${uid}-${conversation.id}`;
  const [text, setText] = useState(() => readDraft(draftKey));
  useEffect(() => { writeDraft(draftKey, text); }, [draftKey, text]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const online = useOnline();
  const log = useRef<HTMLDivElement>(null);
  // Follow new messages only when the student is already reading the latest ones (or just sent one).
  const nearBottom = useRef(true);
  const [confirming, setConfirming] = useState<"cancelled" | "declined" | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const buyer = uid === conversation.buyerId;
  const otherId = buyer ? conversation.sellerId : conversation.buyerId;
  const isBlocked = blocked.includes(otherId);
  const listing = listings.find(item => item.id === conversation.listingId);
  useEffect(() => {
    if (demo) {
      try { setMessages(JSON.parse(localStorage.getItem(`aggie-chat-${conversation.id}`) ?? "[]")); }
      catch { setMessages([]); }
      return;
    }
    // Metadata changes tell us which messages are still only on this device (offline or not yet saved).
    return onSnapshot(query(collection(getFirebase().db, "conversations", conversation.id, "messages"), orderBy("createdAt", "asc")), { includeMetadataChanges: true }, snapshot => {
      setMessages(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Message));
      setPending(new Set(snapshot.docs.filter(item => item.metadata.hasPendingWrites).map(item => item.id)));
    }, () => notify("Unable to load this conversation. Access may have changed."));
  }, [conversation.id, demo, notify]);
  const lastMessage = messages.at(-1);
  useEffect(() => {
    const element = log.current;
    if (!element || !lastMessage) return;
    if (nearBottom.current || lastMessage.senderId === uid) { element.scrollTop = element.scrollHeight; nearBottom.current = true; }
  }, [messages.length, lastMessage, uid]);
  function onLogScroll() {
    const element = log.current;
    if (element) nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX;
  }
  // The message box grows with what's typed, up to the max-height in globals.css (about 6 lines).
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [text]);
  // Opening a chat (or receiving a message while it is open) marks it as read.
  const unread = isUnread(conversation, uid);
  const marked = useRef(0);
  useEffect(() => {
    const at = conversation.lastMessageAt ?? 0;
    if (!unread || marked.current === at) return;
    marked.current = at; markRead(conversation).catch(() => { marked.current = 0; });
  }, [unread, conversation, markRead]);
  const nameOf = (senderId: string) => senderId === uid ? "You" : senderId === conversation.buyerId ? conversation.buyerName : conversation.sellerName;
  const starters = quickReplies[conversation.requestStatus === "accepted" ? "meetup" : buyer ? "buyer" : "seller"];
  function pickStarter(starter: string) { setText(starter); box.current?.focus(); }
  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a line. Ignore Enter while an IME (e.g. Chinese input) is composing.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); form.current?.requestSubmit(); }
  }
  async function send(event: React.FormEvent) {
    event.preventDefault(); if (!text.trim() || busy || isBlocked) return;
    // Clear the box right away: the message shows in the chat (marked "Sending…" until it's saved).
    // If it's refused, the text comes back so nothing typed is lost.
    const draft = text; setBusy(true); setText("");
    try {
      const message = await sendMessage(conversation, draft);
      if (demo) setMessages(current => [...current, message]);
    } catch (error) { setText(current => current || draft); notify((error as Error).message); }
    finally { setBusy(false); }
  }
  async function request(next: RequestStatus) {
    setConfirming(null); setBusy(true); try { await transitionRequest(conversation, next); } catch (error) { notify((error as Error).message); } finally { setBusy(false); }
  }
  const otherName = buyer ? conversation.sellerName : conversation.buyerName;
  const status = conversation.requestStatus;
  // Plain-language request status with the next step and who acts (replaces raw "pending"/"not sent").
  // The item went to someone else or was taken down before this chat's request was accepted.
  const gone = (status === "none" || status === "pending") && listing && listing.status !== "available"
    ? listing.status === "reserved" ? (buyer ? "Another student has reserved this item, so it can’t be requested right now. You can still message each other." : "You reserved this for another buyer. You can still message each other.")
    : "This item has been sold or taken down, so it can’t be requested any more. You can still message each other."
    : null;
  const statusCopy = gone ?? (status === "none" ? (buyer ? "Ready to buy? Send a request and the seller can reserve it for you." : `${otherName} hasn't asked to buy yet.`)
    : status === "pending" ? (buyer ? `Request sent. Waiting for ${otherName} to accept.` : `${otherName} wants to buy this. Accept to reserve it for them.`)
    : status === "accepted" ? "Reserved. Meet somewhere public on campus, then both of you confirm the exchange below."
    : status === "declined" ? "The seller declined this request."
    : status === "cancelled" ? "This request was cancelled."
    : "Purchase confirmed by both students.");
  const steps = ["Requested", "Accepted", "Met up", "Confirmed"];
  const reached = status === "pending" ? 1 : status === "accepted" ? 2 : status === "completed" ? 4 : 0;
  return <div className="chat-panel"><header className="chat-header">{listing && <Link href={`/listings/${conversation.listingId}`} className="chat-thumb" tabIndex={-1} aria-hidden="true"><TilePhoto listing={listing} sizes="64px" label={false} /></Link>}<div><h2><Link href={`/listings/${conversation.listingId}`}>{conversation.listingTitle}</Link></h2><p>{otherName}{listing && <> · {priceLabel(listing.price)} · {listing.area} · Pickup</>}</p></div><button className="text-button" onClick={() => block(otherId).catch(error => notify(error.message))}>{isBlocked ? "Unblock" : "Block"}</button></header>
    <section className="request-panel" aria-label="Purchase request">
      {status !== "declined" && status !== "cancelled" && <ol className="request-steps" aria-label="Purchase progress">{steps.map((step, index) => <li key={step} className={index < reached ? "is-done" : index === reached ? "is-current" : undefined} aria-current={index === reached ? "step" : undefined}>{step}</li>)}</ol>}
      <p className="request-copy">{statusCopy}</p>
      {!isBlocked && <div className="request-actions">{buyer && status === "none" && !gone && <button className="button primary" disabled={busy} onClick={() => void request("pending")}>Request to buy</button>}{!confirming && buyer && status === "pending" && <button className="button" disabled={busy} onClick={() => setConfirming("cancelled")}>Cancel request</button>}{!confirming && !buyer && status === "pending" && <>{!gone && <button className="button primary" disabled={busy} onClick={() => void request("accepted")}>Accept request</button>}<button className="button" disabled={busy} onClick={() => setConfirming("declined")}>Decline</button></>}</div>}
      {!isBlocked && confirming && status === "pending" && <div className="inline-confirm" role="group" aria-label={confirming === "declined" ? "Confirm decline" : "Confirm cancellation"}>
        <p>{confirming === "declined" ? `Decline ${otherName}’s request? They can’t ask again for this item.` : "Cancel your request? You can’t ask again for this item."}</p>
        <div className="request-actions"><button className="button danger" disabled={busy} onClick={() => void request(confirming)}>{confirming === "declined" ? "Yes, decline" : "Yes, cancel"}</button><button className="button" disabled={busy} onClick={() => setConfirming(null)}>Keep</button></div>
      </div>}
    </section>
    {demo && <p className="chat-notice">Preview conversation. Messages stay in this browser; no seller receives them.</p>}
    <div ref={log} onScroll={onLogScroll} className="messages" role="log" aria-label="Conversation messages" aria-live="polite">{messages.length ? groupByDay(messages).map(group => <Fragment key={group.label + group.items[0].id}><p className="day-divider"><span>{group.label}</span></p>{group.items.map(message => <div key={message.id} className={`message ${message.senderId === uid ? "mine" : ""}`}><p>{message.text}</p><small>{nameOf(message.senderId)} · {pending.has(message.id) ? (online ? "Sending…" : "Not sent yet") : new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></div>)}</Fragment>) : <p className="messages-empty">Say hello, ask about the piece, and agree on a pickup plan.</p>}</div>
    {isBlocked ? <p className="chat-notice">You’ve blocked this student. Unblock them to send messages.</p> : <>{!text && <div className="quick-replies" aria-label="Quick replies">{starters.map(starter => <button key={starter} type="button" className="chip" onClick={() => pickStarter(starter)}>{starter}</button>)}</div>}<form ref={form} className="message-form" onSubmit={send}><label className="sr-only" htmlFor="chat-message">Message</label><textarea ref={box} id="chat-message" placeholder={`Message ${otherName}…`} required maxLength={2000} value={text} onKeyDown={onKeyDown} onChange={event => setText(event.target.value)} /><button className="button primary send-button" disabled={busy || !text.trim()}>{busy ? "Sending…" : "Send"}</button></form>{!online && <p className="chat-notice" role="status">You’re offline. Messages will send when you’re back online.</p>}</>}
    <p className="chat-notice chat-rules">Agree on payment before you meet. Pickup only: no shipping or delivery. Keep personal details private. External payments are not verified by the platform.</p>
    <PurchaseConfirmation conversation={conversation} currentUserId={uid}
    paymentRequired={listing?.price !== 0} disabled={isBlocked || busy}
    onAction={action => confirmPurchase(conversation.id, action)} /><TrustFeedback conversation={conversation} currentUserId={uid}
    listing={listings.find(item => item.id === conversation.listingId)} onSubmit={input => recordTrust(conversation.id, input)} /></div>;
}
const requestLabel: Record<RequestStatus, string> = { none: "", pending: "Request sent", accepted: "Reserved", declined: "Declined", cancelled: "Cancelled", completed: "Sold" };
export function InboxPage() {
  const { conversations, uid, unread: unreadTotal } = useMarketplace();
  const { params, reader } = useUrlParams();
  const phone = usePhone();
  useUnreadTitle(unreadTotal);
  const selected = params?.get("conversation") ?? null;
  const accessible = sortConversations(conversations.filter(conversation => conversation.participantIds.includes(uid)));
  // Desktop opens the newest chat beside the list. A phone shows only the list until a chat is chosen,
  // so nothing is opened (or marked read) that the student hasn't seen.
  const active = accessible.find(conversation => conversation.id === selected) ?? (phone === false ? accessible[0] : undefined);
  const listHidden = phone === true && Boolean(active);
  return <Shell>{reader}<div className="page-container"><header className="page-heading"><h1>Inbox</h1><p>Questions, pickup plans and requests to buy.</p></header><AccessGate>{
    // Opening a chat marks it read, so no chat opens until the URL has said which one.
    !params ? <LoadingState label="Loading conversations" /> : accessible.length ? <div className="inbox-layout">{listHidden ? <Link href="/inbox" className="text-link inbox-back">← All conversations</Link> : <nav className="conversation-list" aria-label="Your conversations">{accessible.map(conversation => { const unread = isUnread(conversation, uid) && active?.id !== conversation.id; return <Link key={conversation.id} href={`/inbox?conversation=${conversation.id}`} className={unread ? "unread" : undefined} aria-current={active?.id === conversation.id ? "true" : undefined}>
          <span className="conversation-top"><strong>{conversation.listingTitle}</strong>{conversation.lastMessageAt && <time dateTime={new Date(conversation.lastMessageAt).toISOString()}>{shortTime(conversation.lastMessageAt)}</time>}</span>
          <span className="conversation-preview">{unread && <span className="unread-dot" aria-label="Unread" role="img" />}{previewText(conversation, uid)}</span>
          <span>{uid === conversation.buyerId ? conversation.sellerName : conversation.buyerName}{conversation.requestStatus !== "none" && <> · {requestLabel[conversation.requestStatus]}</>}</span></Link>; })}</nav>}{active && <Chat key={active.id} conversation={active} />}</div> : <EmptyState title="No conversations yet." action={<Link href="/browse" className="button primary">Browse furniture</Link>}>Open a listing and message the seller to get started. Your conversations and purchase requests will appear here.</EmptyState>}</AccessGate></div></Shell>;
}
