"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import { groupByDay, isUnread, previewText, quickReplies, shortTime, sortConversations, type Conversation, type Message, type RequestStatus } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { PurchaseConfirmation } from "./purchase-confirmation";
import { TrustFeedback } from "./trust-feedback";
import { AccessGate, EmptyState, Icon, Shell } from "./ui";

function Chat({ conversation }: { conversation: Conversation }) {
  const { uid, demo, blocked, listings, transitionRequest, confirmPurchase, recordTrust, block, notify, sendMessage, markRead } = useMarketplace();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const messagesEnd = useRef<HTMLDivElement>(null);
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
    return onSnapshot(query(collection(getFirebase().db, "conversations", conversation.id, "messages"), orderBy("createdAt", "asc")), snapshot => {
      setMessages(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Message));
    }, () => notify("Unable to load this conversation. Access may have changed."));
  }, [conversation.id, demo, notify]);
  useEffect(() => { messagesEnd.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);
  // Opening a chat (or receiving a message while it is open) marks it as read.
  const unread = isUnread(conversation, uid);
  const marked = useRef(0);
  useEffect(() => {
    const at = conversation.lastMessageAt ?? 0;
    if (!unread || marked.current === at) return;
    marked.current = at; markRead(conversation).catch(() => { marked.current = 0; });
  }, [unread, conversation, markRead]);
  const nameOf = (senderId: string) => senderId === uid ? "You" : senderId === conversation.buyerId ? conversation.buyerName : conversation.sellerName;
  const starters = quickReplies[buyer ? "buyer" : "seller"];
  function pickStarter(starter: string) { setText(starter); box.current?.focus(); }
  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a line. Ignore Enter while an IME (e.g. Chinese input) is composing.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); form.current?.requestSubmit(); }
  }
  async function send(event: React.FormEvent) {
    event.preventDefault(); if (!text.trim() || busy || isBlocked) return; setBusy(true);
    try {
      const message = await sendMessage(conversation, text);
      if (demo) setMessages(current => [...current, message]);
      setText("");
    } catch (error) { notify((error as Error).message); }
    finally { setBusy(false); }
  }
  async function request(next: RequestStatus) {
    setBusy(true); try { await transitionRequest(conversation, next); } catch (error) { notify((error as Error).message); } finally { setBusy(false); }
  }
  return <div className="chat-panel"><header className="chat-header"><div><h2><Link href={`/listings/${conversation.listingId}`}>{conversation.listingTitle}</Link></h2><p>{buyer ? conversation.sellerName : conversation.buyerName}</p></div><button className="text-button" onClick={() => block(otherId).catch(error => notify(error.message))}>{isBlocked ? "Unblock" : "Block"}</button></header><section className="request-panel" aria-label="Purchase request"><p>Purchase request: <strong>{conversation.requestStatus === "none" ? "not sent" : conversation.requestStatus}</strong></p>
    {!isBlocked && <>{buyer && conversation.requestStatus === "none" && <button className="button primary" disabled={busy} onClick={() => void request("pending")}>Request to buy</button>}{buyer && conversation.requestStatus === "pending" && <button className="button" disabled={busy} onClick={() => void request("cancelled")}>Cancel request</button>}{!buyer && conversation.requestStatus === "pending" && <><button className="button primary" disabled={busy} onClick={() => void request("accepted")}>Accept request</button><button className="button" disabled={busy} onClick={() => void request("declined")}>Decline</button></>}</>}
    {conversation.requestStatus === "accepted" && <p>Reserved. Both students must confirm after the in-person exchange.</p>}
  </section><PurchaseConfirmation conversation={conversation} currentUserId={uid}
    paymentRequired={listing?.price !== 0} disabled={isBlocked || busy}
    onAction={action => confirmPurchase(conversation.id, action)} /><TrustFeedback conversation={conversation} currentUserId={uid}
    listing={listings.find(item => item.id === conversation.listingId)} onSubmit={input => recordTrust(conversation.id, input)} />{demo && <p className="chat-notice">Preview conversation. Messages stay in this browser; no seller receives them.</p>}<div className="messages" role="log" aria-label="Conversation messages" aria-live="polite">{messages.length ? groupByDay(messages).map(group => <Fragment key={group.label + group.items[0].id}><p className="day-divider"><span>{group.label}</span></p>{group.items.map(message => <div key={message.id} className={`message ${message.senderId === uid ? "mine" : ""}`}><p>{message.text}</p><small>{nameOf(message.senderId)} · {new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></div>)}</Fragment>) : <p className="field-help">Say hello, ask about the furniture, and agree on a pickup plan.</p>}<div ref={messagesEnd} /></div>{isBlocked ? <p className="chat-notice">You’ve blocked this student. Unblock them to send messages.</p> : <>{!text && <div className="quick-replies" aria-label="Quick replies">{starters.map(starter => <button key={starter} type="button" className="chip" onClick={() => pickStarter(starter)}>{starter}</button>)}</div>}<form ref={form} className="message-form" onSubmit={send}><label className="sr-only" htmlFor="chat-message">Message</label><textarea ref={box} id="chat-message" placeholder="Write a message… (Enter to send, Shift+Enter for a new line)" required maxLength={2000} value={text} onKeyDown={onKeyDown} onChange={event => setText(event.target.value)} /><button className="button primary" aria-label="Send message" disabled={busy || !text.trim()}><Icon name="send" size={18} /></button></form></>}<p className="chat-notice">Pickup only: no shipping or delivery. Keep personal details private. External payments are not verified by the platform.</p></div>;
}
export function InboxPage() {
  const { conversations, uid } = useMarketplace();
  const selected = useSearchParams().get("conversation");
  const accessible = sortConversations(conversations.filter(conversation => conversation.participantIds.includes(uid)));
  const active = accessible.find(conversation => conversation.id === selected) ?? accessible[0];
  return <Shell><div className="page-container"><header className="page-heading"><span className="eyebrow">GOOD FINDS START WITH A HELLO</span><h1>Your inbox.</h1><p>Ask a question. Make a plan. Find a new home for good furniture.</p></header><AccessGate>{accessible.length ? <div className="inbox-layout"><nav className="conversation-list" aria-label="Your conversations">{accessible.map(conversation => { const unread = isUnread(conversation, uid) && active?.id !== conversation.id; return <Link key={conversation.id} href={`/inbox?conversation=${conversation.id}`} className={unread ? "unread" : undefined} aria-current={active?.id === conversation.id ? "true" : undefined}>
          <span className="conversation-top"><strong>{conversation.listingTitle}</strong>{conversation.lastMessageAt && <time dateTime={new Date(conversation.lastMessageAt).toISOString()}>{shortTime(conversation.lastMessageAt)}</time>}</span>
          <span className="conversation-preview">{unread && <span className="unread-dot" aria-label="Unread" role="img" />}{previewText(conversation, uid)}</span>
          <span>{uid === conversation.buyerId ? conversation.sellerName : conversation.buyerName} · {conversation.requestStatus === "none" ? "Conversation" : conversation.requestStatus}</span></Link>; })}</nav>{active && <Chat key={active.id} conversation={active} />}</div> : <EmptyState icon="message" title="Your next conversation starts with a find." action={<Link href="/browse" className="button primary">Browse furniture<Icon name="arrow" size={18} /></Link>}>Open a listing and message the seller to get started. Your conversations and purchase requests will appear here.</EmptyState>}</AccessGate></div></Shell>;
}
