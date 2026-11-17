"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { addDoc, collection, deleteDoc, doc, getDoc, limit, onSnapshot, orderBy, query, runTransaction, setDoc, updateDoc, where } from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { firebaseConfigured, getFirebase } from "@/lib/firebase";
import { canTransition, isStudent, validateListing, type Conversation, type Listing, type ListingInput, type PurchaseAction, type RequestStatus } from "@/lib/domain";
import { applyPreviewPurchaseAction, restorePreviewConversation, updatePurchaseConfirmation } from "@/lib/purchase-confirmation";
import { sampleListings } from "@/lib/sample-data";

const PREVIEW_ID = "preview-student";
interface MarketplaceContextValue {
  demo: boolean; user: User | null; member: boolean; uid: string; loading: boolean;
  listings: Listing[]; saved: string[]; skipped: string[]; blocked: string[]; conversations: Conversation[];
  notice: string; notify: (message: string) => void;
  toggleSave: (id: string) => Promise<void>; skip: (id: string) => Promise<void>; resetSkipped: () => Promise<void>;
  saveListing: (input: ListingInput, files: File[], existing?: Listing) => Promise<string>;
  deleteListing: (listing: Listing) => Promise<void>;
  startConversation: (listing: Listing) => Promise<string>;
  transitionRequest: (conversation: Conversation, next: RequestStatus) => Promise<void>;
  confirmPurchase: (conversationId: string, action: PurchaseAction) => Promise<void>;
  block: (uid: string) => Promise<void>; report: (listingId: string, reason: string) => Promise<void>;
  logOut: () => Promise<void>;
}
const Context = createContext<MarketplaceContextValue | null>(null);
export function useMarketplace() {
  const context = useContext(Context);
  if (!context) throw new Error("MarketplaceProvider is required.");
  return context;
}

async function previewImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  canvas.width = bitmap.width * ratio; canvas.height = bitmap.height * ratio;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/webp", 0.75);
}

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const demo = !firebaseConfigured;
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!demo);
  const [listings, setListings] = useState<Listing[]>(demo ? sampleListings : []);
  const [saved, setSaved] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const member = isStudent(user?.email, user?.emailVerified ?? false);
  const uid = demo ? PREVIEW_ID : user?.uid ?? "";
  const notify = useCallback((message: string) => setNotice(message), []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!demo) return;
    try {
      const raw = localStorage.getItem("aggie-preview-v1");
      if (raw) {
        const state = JSON.parse(raw);
        if (Array.isArray(state.listings)) setListings(state.listings.map((item: Listing) => {
          const fixture = sampleListings.find(sample => sample.id === item.id);
          return fixture ? { ...item, imageUrls: fixture.imageUrls } : item;
        }));
        if (Array.isArray(state.saved)) setSaved(state.saved);
        if (Array.isArray(state.skipped)) setSkipped(state.skipped);
        if (Array.isArray(state.conversations)) setConversations(state.conversations.map(restorePreviewConversation));
        if (Array.isArray(state.blocked)) setBlocked(state.blocked);
      }
    } catch { notify("Your previous preview could not be restored. Starting fresh."); }
    setReady(true);
  }, [demo, notify]);

  useEffect(() => {
    if (!demo || !ready) return;
    try { localStorage.setItem("aggie-preview-v1", JSON.stringify({ listings, saved, skipped, conversations, blocked })); }
    catch { notify("Browser storage is full or unavailable. Preview changes may not survive a refresh."); }
  }, [demo, ready, listings, saved, skipped, conversations, blocked, notify]);

  useEffect(() => {
    if (demo) return;
    return onAuthStateChanged(getFirebase().auth, next => {
      setUser(next); setLoading(false);
      if (!isStudent(next?.email, next?.emailVerified ?? false)) {
        setListings([]); setSaved([]); setSkipped([]); setBlocked([]); setConversations([]);
      }
    }, () => { setLoading(false); notify("Unable to connect to student sign-in. Please try again."); });
  }, [demo, notify]);

  useEffect(() => {
    if (demo || !member || !user) return;
    const { db } = getFirebase();
    setLoading(true);
    const fail = () => { setLoading(false); notify("Unable to load marketplace data. Check your connection and project access."); };
    const unsubscribers = [
      onSnapshot(query(collection(db, "listings"), orderBy("createdAt", "desc"), limit(200)), snapshot => {
        setListings(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Listing)); setLoading(false);
      }, fail),
      onSnapshot(collection(db, "users", user.uid, "saved"), snapshot => setSaved(snapshot.docs.map(item => item.id)), fail),
      onSnapshot(collection(db, "users", user.uid, "skipped"), snapshot => setSkipped(snapshot.docs.map(item => item.id)), fail),
      onSnapshot(collection(db, "users", user.uid, "blocks"), snapshot => setBlocked(snapshot.docs.map(item => item.id)), fail),
      onSnapshot(query(collection(db, "conversations"), where("participantIds", "array-contains", user.uid)), snapshot => {
        setConversations(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Conversation));
      }, fail),
    ];
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  }, [demo, member, user, notify]);

  function requireMember() { if (!demo && !member) throw new Error("Sign in and verify your UC Davis email to continue."); }
  async function toggleSave(id: string) {
    requireMember();
    const exists = saved.includes(id);
    if (demo) setSaved(current => exists ? current.filter(value => value !== id) : [...current, id]);
    else {
      const target = doc(getFirebase().db, "users", uid, "saved", id);
      if (exists) await deleteDoc(target); else await setDoc(target, { createdAt: Date.now() });
    }
    notify(exists ? "Removed from saved furniture." : "Saved. Find it in your Saved tab.");
  }
  async function skip(id: string) {
    requireMember();
    if (demo) setSkipped(current => [...new Set([...current, id])]);
    else await setDoc(doc(getFirebase().db, "users", uid, "skipped", id), { createdAt: Date.now() });
    notify("Skipped. On to the next find.");
  }
  async function resetSkipped() {
    requireMember();
    if (demo) setSkipped([]);
    else await Promise.all(skipped.map(id => deleteDoc(doc(getFirebase().db, "users", uid, "skipped", id))));
  }
  async function saveListing(input: ListingInput, files: File[], existing?: Listing) {
    requireMember();
    const error = validateListing(input); if (error) throw new Error(error);
    if (existing && existing.ownerId !== uid) throw new Error("You can only edit your own listings.");
    if (files.length > 4 || files.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)) throw new Error("Use up to four JPG, PNG, or WebP photos, each under 5 MB.");
    if (!files.length && !existing?.imageUrls.length) throw new Error("Add at least one photo of your furniture.");
    const id = existing?.id ?? crypto.randomUUID();
    let imageUrls = existing?.imageUrls ?? [];
    const uploaded: ReturnType<typeof ref>[] = [];
    try {
      if (files.length) {
        if (demo) imageUrls = await Promise.all(files.map(previewImage));
        else {
          imageUrls = [];
          for (const file of files) {
            const image = ref(getFirebase().storage, `listings/${uid}/${id}/${crypto.randomUUID()}`);
            await uploadBytes(image, file, { contentType: file.type }); uploaded.push(image);
            imageUrls.push(await getDownloadURL(image));
          }
        }
      }
      const listing: Listing = { ...existing, ...input, title: input.title.trim(), description: input.description.trim(), dimensions: input.dimensions.trim(),
        id, ownerId: uid, ownerName: existing?.ownerName ?? (demo ? "You (preview)" : user?.displayName || "Aggie student"), imageUrls,
        createdAt: existing?.createdAt ?? Date.now(), status: existing?.status ?? "available" };
      if (demo) setListings(current => [listing, ...current.filter(item => item.id !== id)]);
      else { const { id: ignored, ...data } = listing; void ignored; await setDoc(doc(getFirebase().db, "listings", id), data); }
      notify(existing ? "Listing updated." : demo ? "Preview listing created in this browser." : "Your furniture is listed.");
      return id;
    } catch (error) {
      await Promise.allSettled(uploaded.map(image => deleteObject(image)));
      throw error;
    }
  }
  async function deleteListing(listing: Listing) {
    requireMember(); if (listing.ownerId !== uid) throw new Error("You can only remove your own listings.");
    if (listing.status !== "available") throw new Error("Reserved furniture must be completed or cancelled through its accepted conversation.");
    // Archive instead of deleting so existing requests retain a stable listing reference.
    if (demo) setListings(current => current.map(item => item.id === listing.id ? { ...item, status: "sold" } : item));
    else await updateDoc(doc(getFirebase().db, "listings", listing.id), { status: "sold" });
    notify("Listing marked as sold and removed from browsing.");
  }
  async function startConversation(listing: Listing) {
    requireMember();
    if (listing.ownerId === uid) throw new Error("This is your own listing.");
    if (blocked.includes(listing.ownerId)) throw new Error("Unblock this seller before contacting them.");
    if (listing.status !== "available") throw new Error("This furniture is no longer available.");
    const id = `${listing.id}_${uid}`;
    const conversation: Conversation = { id, listingId: listing.id, listingTitle: listing.title, buyerId: uid, sellerId: listing.ownerId,
      participantIds: [uid, listing.ownerId], buyerName: demo ? "You (preview)" : user?.displayName || "Aggie student", sellerName: listing.ownerName,
      createdAt: Date.now(), requestStatus: "none" };
    if (demo) setConversations(current => current.some(item => item.id === id) ? current : [conversation, ...current]);
    else {
      const target = doc(getFirebase().db, "conversations", id);
      if (!(await getDoc(target)).exists()) { const { id: ignored, ...data } = conversation; void ignored; await setDoc(target, data); }
    }
    return id;
  }
  async function transitionRequest(conversation: Conversation, next: RequestStatus) {
    requireMember();
    const current = conversations.find(item => item.id === conversation.id);
    if (!current) throw new Error("This conversation is no longer available.");
    conversation = current;
    const otherId = uid === conversation.buyerId ? conversation.sellerId : conversation.buyerId;
    if (blocked.includes(otherId)) throw new Error("Unblock this student before changing the request.");
    const role = uid === conversation.buyerId ? "buyer" : "seller";
    if (!conversation.participantIds.includes(uid) || !canTransition(conversation.requestStatus, next, role)) throw new Error("This request can no longer be changed that way.");
    if (demo) {
      const listing = listings.find(item => item.id === conversation.listingId);
      if (!listing || (["pending", "accepted"].includes(next) && listing.status !== "available")) throw new Error("This furniture is no longer available.");
      setConversations(current => current.map(item => item.id === conversation.id ? { ...item, requestStatus: next } : item));
      if (next === "accepted") setListings(current => current.map(item => item.id === conversation.listingId ? { ...item, status: "reserved", acceptedConversationId: conversation.id } : item));
    } else {
      const { db } = getFirebase();
      await runTransaction(db, async transaction => {
        const conversationRef = doc(db, "conversations", conversation.id);
        const listingRef = doc(db, "listings", conversation.listingId);
        const fresh = await transaction.get(conversationRef);
        const listing = await transaction.get(listingRef);
        if (!fresh.exists() || !listing.exists() || !canTransition(fresh.data().requestStatus, next, role)) throw new Error("This request has changed. Please refresh.");
        if (["pending", "accepted"].includes(next) && listing.data().status !== "available") throw new Error("This furniture is no longer available.");
        transaction.update(conversationRef, { requestStatus: next });
        if (next === "accepted") transaction.update(listingRef, { status: "reserved", acceptedConversationId: conversation.id });
      });
    }
    notify(`Purchase request ${next === "pending" ? "sent" : next}.`);
  }
  async function confirmPurchase(conversationId: string, action: PurchaseAction) {
    requireMember();
    const conversation = conversations.find(item => item.id === conversationId);
    if (!conversation || !conversation.participantIds.includes(uid)) throw new Error("This conversation is no longer available.");
    const otherId = uid === conversation.buyerId ? conversation.sellerId : conversation.buyerId;
    if (blocked.includes(otherId)) throw new Error("Unblock this student before changing the exchange.");
    if (demo) {
      const listing = listings.find(item => item.id === conversation.listingId);
      if (!listing) throw new Error("This furniture listing is no longer available.");
      const next = applyPreviewPurchaseAction(conversation, listing, uid, action);
      setConversations(current => current.map(item => item.id === conversationId ? next.conversation : item));
      setListings(current => current.map(item => item.id === listing.id ? next.listing : item));
    } else await updatePurchaseConfirmation(conversationId, action);
  }
  async function block(otherId: string) {
    requireMember(); if (otherId === uid) throw new Error("You cannot block yourself.");
    const exists = blocked.includes(otherId);
    if (demo) setBlocked(current => exists ? current.filter(value => value !== otherId) : [...current, otherId]);
    else {
      const target = doc(getFirebase().db, "users", uid, "blocks", otherId);
      if (exists) await deleteDoc(target); else await setDoc(target, { createdAt: Date.now() });
    }
    notify(exists ? "Student unblocked." : "Student blocked. You will no longer see their listings.");
  }
  async function report(listingId: string, reason: string) {
    requireMember(); if (reason.trim().length < 10 || reason.length > 1000) throw new Error("Describe the issue in 10–1,000 characters.");
    if (!demo) await addDoc(collection(getFirebase().db, "reports"), { reporterId: uid, listingId, reason: reason.trim(), createdAt: Date.now(), status: "open" });
    if (demo) {
      const reports = JSON.parse(localStorage.getItem("aggie-preview-reports") ?? "[]");
      localStorage.setItem("aggie-preview-reports", JSON.stringify([...reports, { listingId, reason: reason.trim(), createdAt: Date.now() }]));
    }
    notify(demo ? "Preview report saved in this browser; it has not been sent to a moderator." : "Report submitted for review.");
  }
  async function logOut() { if (!demo) await signOut(getFirebase().auth); }
  return <Context.Provider value={{ demo, user, member, uid, loading, listings, saved, skipped, blocked, conversations, notice, notify, toggleSave, skip, resetSkipped, saveListing, deleteListing, startConversation, transitionRequest, confirmPurchase, block, report, logOut }}>{children}</Context.Provider>;
}
