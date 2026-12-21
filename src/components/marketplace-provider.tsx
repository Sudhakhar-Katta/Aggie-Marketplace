"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { onIdTokenChanged, signOut, updateProfile, type User } from "firebase/auth";
import { collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { firebaseConfigured, getFirebase } from "@/lib/firebase";
import { MEMBER_HINT_ATTRIBUTE, MEMBER_HINT_KEY } from "@/lib/first-paint";
import { afterReport, canTransition, checkMessage, MESSAGE_BURST, messageBurstNotice, sendFailureMessage, withinMessageBurst, isUnread, readField, reportId, unreadCount, validateListing, validatePhotos, withConditionSource, type Conversation, type DemoExchange, type Listing, type ListingInput, type Message, type PurchaseAction, type Report, type RequestStatus } from "@/lib/domain";
import { applyPreviewPurchaseAction, restorePreviewConversation, updatePurchaseConfirmation } from "@/lib/purchase-confirmation";
import { defaultOnboarding, normalizeOnboarding, type Onboarding } from "@/lib/onboarding";
import { previewListings } from "@/lib/sample-data";
import { friendlyStorageError } from "@/lib/storage-errors";
import { listingPhoto } from "@/lib/listing-photo";
import { hasUcDavisAccess } from "@/lib/access";
import { disableGoogleAutoSelect } from "@/lib/google-identity";
import type { TrustEventInput } from "@/lib/trust-events";

const PREVIEW_ID = "preview-student";
const PREVIEW_REPORTS = "aggie-preview-reports";
const ONBOARDING_STORAGE_KEY = "aggie-onboarding-v1";
/** Preview only: a random per-browser id that keys Compare/preference state, so each preview visitor gets their own pairs. */
export const PREVIEW_USER_KEY = "aggie-preview-user-v1";
/** localStorage key for one user's preview preference state. */
export const preferenceStorageKey = (id: string) => `aggie-preferences-v1-${id}`;
function newPreviewUserId() { return `preview-${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`; }
export type ModerationAction = "restore" | "hide" | "remove";
/** Shown to other students when someone hasn't typed a first name. */
export const DEFAULT_NAME = "Aggie student";
interface MarketplaceContextValue {
  /** `member`: this sign-in came from /api/auth/google (read from the ID token, never from an email). */
  demo: boolean; user: User | null; member: boolean; uid: string; loading: boolean;
  /** The first name the student typed (never Google's name); "" until they add one. */
  displayName: string;
  /** Saves the typed first name on the account and refreshes the app's copy before anything is posted with it. */
  saveDisplayName: (name: string) => Promise<void>;
  /** Moderator lists that failed to load, so /admin shows the error instead of an empty list. */
  moderationError: string;
  /** Who Compare/preference state belongs to: the signed-in uid, or the preview visitor's random id ("" until restored). */
  preferenceUid: string;
  /** Preview only: wipe all local preview state and start as a brand-new visitor (new preference id). */
  resetPreview: () => void;
  /** Preview only: restart onboarding as a new visitor (new preference id, fresh setup and Compare state). */
  restartPreviewOnboarding: () => void;
  /** Moderator: has an admins/{uid} document (always true in the local preview so the page can be explored). */
  admin: boolean; reports: Report[];
  moderateListing: (listing: Listing, action: ModerationAction) => Promise<void>;
  hideSellerListings: (ownerId: string) => Promise<number>;
  /** Set when the public listings couldn't load (connected mode), so pages show an error instead of "nothing listed". */
  listingsError: string;
  /** Subscribes to the public listings again after a failure. */
  retryListings: () => void;
  /** Reads one listing that isn't in `listings` (which holds the newest 200). null when it's missing or not readable. */
  fetchListing: (id: string) => Promise<Listing | null>;
  listings: Listing[]; saved: string[]; skipped: string[]; blocked: string[]; conversations: Conversation[];
  /** Read-only example chats for sold demo listings (members only; preview has none). Browse shows those listings, marked Sold. */
  demoExchanges: DemoExchange[];
  notice: string; notify: (message: string) => void;
  toggleSave: (id: string) => Promise<void>; skip: (id: string) => Promise<void>; resetSkipped: () => Promise<void>; unskip: (id: string) => Promise<void>;
  /** The form chooses a new listing's ID, so an AI estimate can be linked to it before it's saved. */
  /** `onProgress(n, total)` is called as each photo starts uploading (connected mode). */
  saveListing: (id: string, input: ListingInput, files: File[], existing?: Listing, onProgress?: (n: number, total: number) => void) => Promise<string>;
  deleteListing: (listing: Listing) => Promise<void>;
  startConversation: (listing: Listing) => Promise<string>;
  transitionRequest: (conversation: Conversation, next: RequestStatus) => Promise<void>;
  /** Conversations with a message from the other student that you haven't opened yet. */
  unread: number;
  sendMessage: (conversation: Conversation, text: string) => Promise<Message>;
  markRead: (conversation: Conversation) => Promise<void>;
  confirmPurchase: (conversationId: string, action: PurchaseAction) => Promise<void>;
  /** Sends post-meetup feedback or a report about the other student to the trust agent (via /api/trust/events). */
  recordTrust: (conversationId: string, input: TrustEventInput) => Promise<void>;
  block: (uid: string) => Promise<void>; report: (listingId: string, reason: string) => Promise<void>;
  /** First-run setup answers for the signed-in member (or the preview visitor); null until first saved. */
  onboarding: Onboarding | null;
  saveOnboarding: (partial: Partial<Onboarding>) => Promise<void>;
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
  const [listings, setListings] = useState<Listing[]>(demo ? previewListings : []);
  const [ownListings, setOwnListings] = useState<Listing[]>([]);
  const [flaggedListings, setFlaggedListings] = useState<Listing[]>([]);
  const [listingsError, setListingsError] = useState("");
  const [listingsAttempt, setListingsAttempt] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [demoExchanges, setDemoExchanges] = useState<DemoExchange[]>([]);
  const [onboarding, setOnboarding] = useState<Onboarding | null>(null);
  const onboardingRef = useRef<Onboarding | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [previewUserId, setPreviewUserId] = useState("");
  // Read from the ID token: only sign-ins made by /api/auth/google carry the mark (see src/lib/access.ts).
  const [member, setMember] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [moderationError, setModerationError] = useState("");
  // Whose saved setup has loaded. Until it's this member's, `onboarding` can't tell "not finished" from "not loaded".
  const [onboardingUid, setOnboardingUid] = useState("");
  const uid = demo ? PREVIEW_ID : user?.uid ?? "";
  const preferenceUid = demo ? previewUserId : user?.uid ?? "";
  const admin = demo || (member && isAdmin);
  // Public listings, plus your own and (for admins) reported ones, which may be hidden.
  const allListings = useMemo(() => {
    const byId = new Map<string, Listing>();
    for (const item of [...listings, ...ownListings, ...flaggedListings]) byId.set(item.id, item);
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
  }, [listings, ownListings, flaggedListings]);
  const notify = useCallback((message: string) => setNotice(message), []);
  // Keep the ref in step with onboarding set from preview restore or a member's Firestore snapshot.
  useEffect(() => { onboardingRef.current = onboarding; }, [onboarding]);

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
        if (Array.isArray(state.listings)) setListings(state.listings.map((stored: Listing) => {
          const item = { ...stored, hidden: stored.hidden ?? false, reportCount: stored.reportCount ?? 0 };
          const fixture = previewListings.find(sample => sample.id === item.id);
          return fixture ? { ...item, imageUrls: fixture.imageUrls, area: fixture.area } : item;
        }));
        if (Array.isArray(state.saved)) setSaved(state.saved);
        if (Array.isArray(state.skipped)) setSkipped(state.skipped);
        if (Array.isArray(state.conversations)) setConversations(state.conversations.map(restorePreviewConversation));
        if (Array.isArray(state.blocked)) setBlocked(state.blocked);
      }
    } catch { notify("Your previous preview could not be restored. Starting fresh."); }
    try {
      const stored = JSON.parse(localStorage.getItem(PREVIEW_REPORTS) ?? "[]");
      if (Array.isArray(stored)) setReports(stored.map((item: Partial<Report>) => ({ reporterId: PREVIEW_ID, status: "open", ...item, id: reportId(String(item.listingId), PREVIEW_ID) }) as Report));
    } catch { /* start with no preview reports */ }
    try {
      let id = localStorage.getItem(PREVIEW_USER_KEY);
      if (!id) { id = newPreviewUserId(); localStorage.setItem(PREVIEW_USER_KEY, id); }
      setPreviewUserId(id);
    } catch { setPreviewUserId(newPreviewUserId()); }
    try {
      const rawOnboarding = localStorage.getItem(ONBOARDING_STORAGE_KEY);
      if (rawOnboarding) setOnboarding(normalizeOnboarding(JSON.parse(rawOnboarding)));
    } catch { /* start onboarding fresh */ }
    setReady(true);
  }, [demo, notify]);

  useEffect(() => {
    if (!demo || !ready) return;
    try {
      localStorage.setItem("aggie-preview-v1", JSON.stringify({ listings, saved, skipped, conversations, blocked }));
      localStorage.setItem(PREVIEW_REPORTS, JSON.stringify(reports));
    }
    catch { notify("Browser storage is full or unavailable. Preview changes may not survive a refresh."); }
  }, [demo, ready, listings, saved, skipped, conversations, blocked, reports, notify]);

  useEffect(() => {
    if (demo) return;
    const { auth } = getFirebase();
    // onIdTokenChanged also runs when a token is renewed, so `member` follows the token the rules will see.
    return onIdTokenChanged(auth, async next => {
      let access = false;
      if (next) {
        try { access = hasUcDavisAccess((await next.getIdTokenResult()).claims); }
        catch { notify("Unable to connect to student sign-in. Please try again."); }
      }
      if (auth.currentUser !== next) return; // signed out or switched accounts meanwhile
      setUser(next); setMember(access); setDisplayName(next?.displayName?.trim() ?? ""); setLoading(false);
      if (!access) {
        setListings([]); setSaved([]); setSkipped([]); setBlocked([]); setConversations([]);
        setOwnListings([]); setFlaggedListings([]); setIsAdmin(false); setReports([]); setOnboarding(null); setOnboardingUid(""); setDemoExchanges([]); setListingsError("");
      }
    }, () => { setLoading(false); notify("Unable to connect to student sign-in. Please try again."); });
  }, [demo, notify]);

  // Keeps the member hint (src/lib/first-paint.ts) true to what Firebase says. Until Firebase answers, whatever the
  // inline script set stands. Preview has no members, so it clears a hint left behind by a connected run on this address.
  useEffect(() => {
    if (!demo && loading && !member) return;
    try { if (member) localStorage.setItem(MEMBER_HINT_KEY, "1"); else localStorage.removeItem(MEMBER_HINT_KEY); }
    catch { /* Storage is unavailable, so there is no hint to keep. */ }
    document.documentElement.toggleAttribute(MEMBER_HINT_ATTRIBUTE, member);
  }, [demo, loading, member]);

  useEffect(() => {
    if (demo || !member || !user) return;
    const { db } = getFirebase();
    setLoading(true);
    const fail = () => { setLoading(false); notify("Unable to load marketplace data. Check your connection and project access."); };
    const unsubscribers = [
      onSnapshot(query(collection(db, "listings"), where("ownerId", "==", user.uid)), snapshot => {
        setOwnListings(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Listing));
      }, fail),
      onSnapshot(doc(db, "admins", user.uid), snapshot => setIsAdmin(snapshot.exists()), () => { setIsAdmin(false); setModerationError("Unable to check moderator access. Reload the page to try again."); }),
      onSnapshot(doc(db, "users", user.uid), snapshot => { setOnboarding(snapshot.exists() ? normalizeOnboarding(snapshot.data()) : null); setOnboardingUid(user.uid); }, () => { setOnboardingUid(user.uid); fail(); }),
      onSnapshot(collection(db, "users", user.uid, "saved"), { includeMetadataChanges: true }, snapshot => { if (!snapshot.metadata.hasPendingWrites) setSaved(snapshot.docs.slice().sort((a, b) => (a.data().createdAt ?? 0) - (b.data().createdAt ?? 0) || a.id.localeCompare(b.id)).map(item => item.id)); }, fail),
      onSnapshot(collection(db, "users", user.uid, "skipped"), { includeMetadataChanges: true }, snapshot => { if (!snapshot.metadata.hasPendingWrites) setSkipped(snapshot.docs.map(item => item.id)); }, fail),
      onSnapshot(collection(db, "users", user.uid, "blocks"), snapshot => setBlocked(snapshot.docs.map(item => item.id)), fail),
      onSnapshot(query(collection(db, "conversations"), where("participantIds", "array-contains", user.uid)), snapshot => {
        setConversations(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Conversation));
      }, fail),
    ];
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  }, [demo, member, user, notify]);

  // Public listings, in their own subscription so "Try again" can restart just this one after a failure.
  useEffect(() => {
    if (demo || !member || !user) return;
    const { db } = getFirebase();
    // Firestore rules only allow browsing listings that are not hidden, so the query must say so.
    return onSnapshot(query(collection(db, "listings"), where("hidden", "==", false), orderBy("createdAt", "desc"), limit(200)), snapshot => {
      setListings(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Listing)); setListingsError(""); setLoading(false);
    }, () => { setListingsError("Couldn’t load furniture. Check your connection and try again."); setLoading(false); });
  }, [demo, member, user, listingsAttempt]);
  // The error stays up until the new subscription answers, so pages never flash "Nothing listed yet" in between.
  const retryListings = useCallback(() => { notify("Trying again…"); setListingsAttempt(value => value + 1); }, [notify]);
  const fetchListing = useCallback(async (id: string): Promise<Listing | null> => {
    if (demo || !member) return null;
    try {
      const snapshot = await getDoc(doc(getFirebase().db, "listings", id));
      return snapshot.exists() ? ({ ...snapshot.data(), id: snapshot.id }) as Listing : null;
    } catch (error) {
      // Hidden listings aren't readable by other students: that's "not here", not a load failure.
      if ((error as { code?: string })?.code === "permission-denied") return null;
      throw error;
    }
  }, [demo, member]);

  // Example chats for sold demo listings: about 20 small docs, read once per member. They're optional, so a failed
  // read (for example, before the rule that allows it is deployed) leaves Browse and listing pages as they were.
  const memberUid = member ? user?.uid ?? "" : "";
  useEffect(() => {
    if (demo || !memberUid) return;
    let active = true;
    getDocs(collection(getFirebase().db, "demoExchanges")).then(snapshot => {
      if (active) setDemoExchanges(snapshot.docs.map(item => ({ ...item.data(), listingId: item.id }) as DemoExchange));
    }, () => undefined);
    return () => { active = false; };
  }, [demo, memberUid]);

  useEffect(() => {
    if (demo || !member || !isAdmin) { if (!demo) { setFlaggedListings([]); setReports([]); } return; }
    const { db } = getFirebase();
    setModerationError("");
    const fail = () => { setModerationError("Unable to load reported listings. Reload the page to try again."); notify("Unable to load moderation data. Check that your admins document exists."); };
    const unsubscribers = [
      onSnapshot(query(collection(db, "listings"), where("reportCount", ">", 0)), snapshot => {
        setFlaggedListings(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Listing));
      }, fail),
      onSnapshot(query(collection(db, "reports"), where("status", "==", "open")), snapshot => {
        setReports(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Report));
      }, fail),
    ];
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  }, [demo, member, isAdmin, notify]);

  function requireMember() { if (!demo && !member) throw new Error("Sign in with UC Davis Google to continue."); }
  // Commit preview storage before exposing a successful decision.
  function persistDecision(nextSaved: string[], nextSkipped: string[]) {
    localStorage.setItem("aggie-preview-v1", JSON.stringify({ listings, saved: nextSaved, skipped: nextSkipped, conversations, blocked }));
  }
  async function toggleSave(id: string) {
    requireMember();
    const exists = saved.includes(id);
    const next = exists ? saved.filter(value => value !== id) : [...saved, id];
    if (demo) persistDecision(next, skipped);
    else {
      const target = doc(getFirebase().db, "users", uid, "saved", id);
      if (exists) await deleteDoc(target); else await setDoc(target, { createdAt: Date.now() });
    }
    setSaved(current => exists ? current.filter(value => value !== id) : [...current.filter(value => value !== id), id]);
    notify(exists ? "Removed from saved furniture." : "Saved. Find it in your Saved tab.");
  }
  async function skip(id: string) {
    requireMember();
    const next = [...new Set([...skipped, id])];
    if (demo) persistDecision(saved, next);
    else await setDoc(doc(getFirebase().db, "users", uid, "skipped", id), { createdAt: Date.now() });
    setSkipped(current => [...new Set([...current, id])]);
    notify("Skipped. On to the next find.");
  }
  async function unskip(id: string) {
    requireMember();
    const next = skipped.filter(value => value !== id);
    if (demo) persistDecision(saved, next);
    else await deleteDoc(doc(getFirebase().db, "users", uid, "skipped", id));
    setSkipped(current => current.filter(value => value !== id));
  }
  async function resetSkipped() {
    requireMember();
    if (demo) { persistDecision(saved, []); setSkipped([]); }
    else { await Promise.all(skipped.map(id => deleteDoc(doc(getFirebase().db, "users", uid, "skipped", id)))); setSkipped(current => current.filter(id => !skipped.includes(id))); }
  }
  async function saveListing(id: string, input: ListingInput, picked: File[], existing?: Listing, onProgress?: (n: number, total: number) => void) {
    requireMember();
    const error = validateListing(input); if (error) throw new Error(error);
    if (existing && existing.ownerId !== uid) throw new Error("You can only edit your own listings.");
    // Redraw every photo as a JPEG (max 2048px) right before upload: this removes EXIF/GPS data and shrinks phone photos.
    // Photos the form already prepared when they were picked are passed through unchanged. The size limit applies to the copy.
    const files: File[] = [];
    for (const file of picked) files.push(await listingPhoto(file));
    const photoError = validatePhotos(files, Boolean(existing?.imageUrls.length)); if (photoError) throw new Error(photoError);
    let imageUrls = existing?.imageUrls ?? [];
    const uploaded: ReturnType<typeof ref>[] = [];
    try {
      if (files.length) {
        if (demo) imageUrls = await Promise.all(files.map(previewImage));
        else {
          imageUrls = [];
          for (const [index, file] of files.entries()) {
            onProgress?.(index + 1, files.length);
            const image = ref(getFirebase().storage, `listings/${uid}/${id}/${crypto.randomUUID()}`);
            await uploadBytes(image, file, { contentType: file.type }); uploaded.push(image);
            imageUrls.push(await getDownloadURL(image));
          }
        }
      }
      const listing: Listing = withConditionSource({ ...existing, ...input, title: input.title.trim(), description: input.description.trim(), dimensions: input.dimensions.trim(),
        id, ownerId: uid, ownerName: existing?.ownerName ?? (demo ? "You (preview)" : displayName || DEFAULT_NAME), imageUrls,
        createdAt: existing?.createdAt ?? Date.now(), status: existing?.status ?? "available",
        hidden: existing?.hidden ?? false, reportCount: existing?.reportCount ?? 0 }, input);
      if (demo) setListings(current => [listing, ...current.filter(item => item.id !== id)]);
      else { const { id: ignored, ...data } = listing; void ignored; await setDoc(doc(getFirebase().db, "listings", id), data); }
      notify(existing ? "Listing updated." : demo ? "Preview listing created in this browser." : "Your furniture is listed.");
      return id;
    } catch (error) {
      await Promise.allSettled(uploaded.map(image => deleteObject(image)));
      // A missing Storage bucket or a common upload failure gets a plain sentence instead of a raw Firebase error.
      throw friendlyStorageError(error);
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
      participantIds: [uid, listing.ownerId], buyerName: demo ? "You (preview)" : displayName || DEFAULT_NAME, sellerName: listing.ownerName,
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
  const unread = useMemo(() => unreadCount(conversations, uid), [conversations, uid]);
  // Times of this student's recent sends, per conversation, for the burst limit.
  const recentSends = useRef(new Map<string, number[]>());
  async function sendMessage(conversation: Conversation, text: string) {
    requireMember();
    const problem = checkMessage(text); if (problem) throw new Error(problem);
    const now = Date.now(), recent = recentSends.current.get(conversation.id) ?? [];
    if (!withinMessageBurst(recent, now)) throw new Error(messageBurstNotice);
    recentSends.current.set(conversation.id, [...recent.filter(at => now - at < MESSAGE_BURST.windowMs), now]);
    if (blocked.includes(uid === conversation.buyerId ? conversation.sellerId : conversation.buyerId)) throw new Error("Unblock this student to send messages.");
    const message: Message = { id: crypto.randomUUID(), senderId: uid, text: text.trim(), createdAt: Date.now() };
    const preview = { lastMessageId: message.id, lastMessageText: message.text, lastMessageAt: message.createdAt, lastSenderId: uid, [readField(conversation, uid)]: message.createdAt };
    if (demo) {
      const key = `aggie-chat-${conversation.id}`;
      let stored: Message[] = [];
      try { stored = JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { /* start a fresh preview chat */ }
      localStorage.setItem(key, JSON.stringify([...stored, message]));
      setConversations(current => current.map(item => item.id === conversation.id ? { ...item, ...preview } : item));
    } else {
      // The message and the inbox preview are written together; the rules check that they match.
      const { db } = getFirebase();
      const batch = writeBatch(db);
      const { id, ...data } = message;
      batch.set(doc(db, "conversations", conversation.id, "messages", id), { ...data, sentAt: serverTimestamp() });
      batch.update(doc(db, "conversations", conversation.id), preview);
      try { await batch.commit(); } catch (error) { throw new Error(sendFailureMessage(error)); }
    }
    return message;
  }
  async function markRead(conversation: Conversation) {
    if (!uid || !conversation.participantIds.includes(uid) || !isUnread(conversation, uid)) return;
    const field = readField(conversation, uid);
    const at = Math.max(Date.now(), conversation.lastMessageAt ?? 0);
    if (demo) setConversations(current => current.map(item => item.id === conversation.id ? { ...item, [field]: at } : item));
    else await updateDoc(doc(getFirebase().db, "conversations", conversation.id), { [field]: at });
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
    } else {
      await updatePurchaseConfirmation(conversationId, action);
      // Completed exchanges and failed meetups feed the trust agent. Never block the exchange on it.
      void postTrust(conversationId, { kind: "sync" }).catch(() => undefined);
    }
  }
  async function postTrust(conversationId: string, input: TrustEventInput) {
    if (!user) throw new Error("Sign in with UC Davis Google to continue.");
    const response = await fetch("/api/trust/events", { method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ conversationId, ...input }) });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Unable to save right now. Try again later.");
  }
  async function recordTrust(conversationId: string, input: TrustEventInput) {
    requireMember();
    if (demo) { notify("Preview: feedback and reports aren't saved. In the real app they go to the moderators' trust agent."); return; }
    await postTrust(conversationId, input);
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
    const target = allListings.find(item => item.id === listingId);
    if (target?.ownerId === uid) throw new Error("You can’t report your own listing.");
    const id = reportId(listingId, uid);
    const entry: Report = { id, reporterId: uid, listingId, reason: reason.trim(), createdAt: Date.now(), status: "open" };
    if (demo) {
      if (reports.some(item => item.id === id)) throw new Error("You’ve already reported this listing.");
      setReports(current => [...current, entry]);
      setListings(current => current.map(item => item.id === listingId ? { ...item, ...afterReport(item) } : item));
      notify("Preview report saved in this browser. Open Moderation to see how an admin reviews it.");
      return;
    }
    const { db } = getFirebase();
    try {
      // The report and the listing's count change together; the third report hides the listing (see firestore.rules).
      await runTransaction(db, async transaction => {
        const listingRef = doc(db, "listings", listingId);
        const fresh = await transaction.get(listingRef);
        if (!fresh.exists()) throw new Error("This listing is no longer available.");
        const { id: ignored, ...data } = entry; void ignored;
        transaction.set(doc(db, "reports", id), data);
        transaction.update(listingRef, afterReport(fresh.data() as Listing));
      });
    } catch (error) {
      if ((error as { code?: string }).code === "permission-denied") throw new Error("You’ve already reported this listing, or it’s no longer available.");
      throw error;
    }
    notify("Report submitted. Thanks for keeping the community safe.");
  }
  function requireAdmin() { if (!admin) throw new Error("Only moderators can do that."); }
  async function moderateListing(listing: Listing, action: ModerationAction) {
    requireAdmin();
    const changes: Partial<Listing> = action === "restore" ? { hidden: false, reportCount: 0 } : action === "hide" ? { hidden: true } : { hidden: true, status: "sold" };
    const closeAs = action === "restore" ? "dismissed" : action === "remove" ? "actioned" : null;
    const open = reports.filter(item => item.listingId === listing.id && item.status === "open");
    if (demo) {
      setListings(current => current.map(item => item.id === listing.id ? { ...item, ...changes } : item));
      if (closeAs) setReports(current => current.map(item => item.listingId === listing.id && item.status === "open" ? { ...item, status: closeAs } : item));
    } else {
      const { db } = getFirebase();
      const batch = writeBatch(db);
      batch.update(doc(db, "listings", listing.id), changes);
      if (closeAs) open.forEach(item => batch.update(doc(db, "reports", item.id), { status: closeAs }));
      await batch.commit();
    }
    notify(action === "restore" ? `“${listing.title}” is visible again; its reports were dismissed.` : action === "hide" ? `“${listing.title}” is hidden from students.` : `“${listing.title}” was taken down.`);
  }
  async function hideSellerListings(ownerId: string) {
    requireAdmin();
    let count = 0;
    if (demo) {
      count = listings.filter(item => item.ownerId === ownerId && !item.hidden).length;
      setListings(current => current.map(item => item.ownerId === ownerId ? { ...item, hidden: true } : item));
    } else {
      const { db } = getFirebase();
      const snapshot = await getDocs(query(collection(db, "listings"), where("ownerId", "==", ownerId), where("hidden", "==", false)));
      for (let start = 0; start < snapshot.docs.length; start += 400) {
        const batch = writeBatch(db);
        snapshot.docs.slice(start, start + 400).forEach(item => batch.update(item.ref, { hidden: true }));
        await batch.commit();
      }
      count = snapshot.size;
    }
    notify(count ? `Hid ${count} more listing${count === 1 ? "" : "s"} from this seller.` : "This seller has no other visible listings.");
    return count;
  }
  const saveOnboarding = useCallback(async (partial: Partial<Onboarding>) => {
    if (!demo && !member) throw new Error("Sign in with UC Davis Google to continue.");
    const next = normalizeOnboarding({ ...(onboardingRef.current ?? defaultOnboarding), ...partial, updatedAt: Date.now() });
    onboardingRef.current = next;
    setOnboarding(next);
    if (demo) { try { localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(next)); } catch { notify("Browser storage is full or unavailable. Your setup may not survive a refresh."); } }
    else if (user) await setDoc(doc(getFirebase().db, "users", user.uid), next);
  }, [demo, member, user, notify]);
  async function logOut() {
    if (demo) return;
    // Signing out here doesn't sign anyone out of Google; at least stop Google's automatic sign-in on this computer.
    disableGoogleAutoSelect();
    // Signing out on purpose drops this tab's unsent chat drafts (inbox.tsx keeps them only for a sign-in that ends by itself).
    try { for (const key of Object.keys(sessionStorage)) if (key.startsWith("aggie-chat-draft-")) sessionStorage.removeItem(key); } catch { /* storage off */ }
    await signOut(getFirebase().auth);
  }
  async function saveDisplayName(name: string) {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 40) throw new Error("Use a first name of 1 to 40 characters.");
    if (demo) return;
    const current = getFirebase().auth.currentUser;
    if (!member || !current) throw new Error("Sign in with UC Davis Google to continue.");
    await updateProfile(current, { displayName: trimmed });
    // Refresh the app's copy of the account so the next listing or message uses the typed name.
    await current.reload();
    setDisplayName(current.displayName?.trim() ?? "");
  }
  /** Mint a new preview visitor id and drop the old one's Compare state. */
  function rotatePreviewUser() {
    const id = newPreviewUserId();
    try {
      if (previewUserId) localStorage.removeItem(preferenceStorageKey(previewUserId));
      localStorage.setItem(PREVIEW_USER_KEY, id);
    } catch { /* storage unavailable: the new id still applies for this session */ }
    setPreviewUserId(id);
  }
  function restartPreviewOnboarding() {
    if (!demo) return;
    try { localStorage.removeItem(ONBOARDING_STORAGE_KEY); sessionStorage.removeItem("aggie-onboarding-redirected"); } catch { /* ignore */ }
    onboardingRef.current = null; setOnboarding(null);
    rotatePreviewUser();
  }
  function resetPreview() {
    if (!demo) return;
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith("aggie-")) localStorage.removeItem(key);
      sessionStorage.removeItem("aggie-onboarding-redirected");
    } catch { /* ignore */ }
    setListings(previewListings); setSaved([]); setSkipped([]); setBlocked([]); setConversations([]); setReports([]);
    onboardingRef.current = null; setOnboarding(null);
    rotatePreviewUser();
    notify("Preview reset. You're starting fresh as a new visitor.");
  }
  return <Context.Provider value={{ demo, user, member, displayName, saveDisplayName, moderationError, uid, preferenceUid, resetPreview, restartPreviewOnboarding, loading: loading || (member && onboardingUid !== user?.uid), admin, reports, moderateListing, hideSellerListings, listingsError, retryListings, fetchListing, listings: allListings, saved, skipped, blocked, conversations, demoExchanges, unread, sendMessage, markRead, notice, notify, toggleSave, skip, unskip, resetSkipped, saveListing, deleteListing, startConversation, transitionRequest, confirmPurchase, recordTrust, block, report, onboarding, saveOnboarding, logOut }}>{children}</Context.Provider>;
}
