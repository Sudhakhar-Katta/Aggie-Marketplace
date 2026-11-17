"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { addDoc, collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { getFirebase } from "@/lib/firebase";
import type { Conversation, Message, RequestStatus } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { PurchaseConfirmation } from "./purchase-confirmation";
import { AccessGate, EmptyState, Icon, Shell } from "./ui";

function Chat({ conversation }: { conversation: Conversation }) {
  const { uid, demo, blocked, listings, transitionRequest, confirmPurchase, block, notify } = useMarketplace();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const messagesEnd = useRef<HTMLDivElement>(null);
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
  async function send(event: React.FormEvent) {
    event.preventDefault(); if (!text.trim() || busy || isBlocked) return; setBusy(true);
    try {
      const message: Message = { id: crypto.randomUUID(), senderId: uid, text: text.trim(), createdAt: Date.now() };
      if (message.text.length > 2000) throw new Error("Keep messages under 2,000 characters.");
      if (demo) { const next = [...messages, message]; localStorage.setItem(`aggie-chat-${conversation.id}`, JSON.stringify(next)); setMessages(next); }
      else { const { id: ignored, ...data } = message; void ignored; await addDoc(collection(getFirebase().db, "conversations", conversation.id, "messages"), data); }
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
    onAction={action => confirmPurchase(conversation.id, action)} />{demo && <p className="chat-notice">Preview conversation. Messages stay in this browser; no seller receives them.</p>}<div className="messages" role="log" aria-label="Conversation messages" aria-live="polite">{messages.length ? messages.map(message => <div key={message.id} className={`message ${message.senderId === uid ? "mine" : ""}`}><p>{message.text}</p><small>{message.senderId === uid ? "You" : "Student"} · {new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></div>) : <p className="field-help">Say hello, ask about the furniture, and agree on a pickup plan.</p>}<div ref={messagesEnd} /></div>{isBlocked ? <p className="chat-notice">You’ve blocked this student. Unblock them to send messages.</p> : <form className="message-form" onSubmit={send}><label className="sr-only" htmlFor="chat-message">Message</label><textarea id="chat-message" placeholder="Write a message…" required maxLength={2000} value={text} onChange={event => setText(event.target.value)} /><button className="button primary" aria-label="Send message" disabled={busy || !text.trim()}><Icon name="send" size={18} /></button></form>}<p className="chat-notice">Keep personal details private. External payments are not verified by the platform.</p></div>;
}
export function InboxPage() {
  const { conversations, uid } = useMarketplace();
  const selected = useSearchParams().get("conversation");
  const accessible = conversations.filter(conversation => conversation.participantIds.includes(uid));
  const active = accessible.find(conversation => conversation.id === selected) ?? accessible[0];
  return <Shell><div className="page-container"><header className="page-heading"><span className="eyebrow">GOOD FINDS START WITH A HELLO</span><h1>Your inbox.</h1><p>Ask a question. Make a plan. Find a new home for good furniture.</p></header><AccessGate>{accessible.length ? <div className="inbox-layout"><nav className="conversation-list" aria-label="Your conversations">{accessible.map(conversation => <Link key={conversation.id} href={`/inbox?conversation=${conversation.id}`} aria-current={active?.id === conversation.id ? "true" : undefined}><strong>{conversation.listingTitle}</strong><span>{uid === conversation.buyerId ? conversation.sellerName : conversation.buyerName} · {conversation.requestStatus === "none" ? "Conversation" : conversation.requestStatus}</span></Link>)}</nav>{active && <Chat key={active.id} conversation={active} />}</div> : <EmptyState icon="message" title="Your next conversation starts with a find." action={<Link href="/" className="button primary">Browse furniture<Icon name="arrow" size={18} /></Link>}>Open a listing and message the seller to get started. Your conversations and purchase requests will appear here.</EmptyState>}</AccessGate></div></Shell>;
}
