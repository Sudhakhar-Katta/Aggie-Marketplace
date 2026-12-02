import { deleteField, doc, getDoc, runTransaction, serverTimestamp, Timestamp, type FieldValue, type Firestore, type UpdateData } from "firebase/firestore";
import { getFirebase } from "./firebase.ts";
import { failedMeetupReasons, type Conversation, type FailedMeetup, type Listing, type PurchaseAction } from "./domain.ts";
import { hasUcDavisAccess } from "./access.ts";

export interface PurchaseUpdate {
  conversation: UpdateData<Conversation>;
  listing?: UpdateData<Listing>;
}

/**
 * Pure transition planner for transactions and preview adapters. Always pass fresh
 * conversation/listing data. Preview adapters should use Timestamp.now(), apply
 * both patches together, and remove acceptedConversationId on cancellation.
 * No unilateral cancellation after either person has attested to an exchange:
 * those students must discuss the issue and jointly resume confirmation.
 */
/** How long the other student has to answer a failed-meetup report before a cancel vote can release the reservation alone. */
export const NO_RESPONSE_MS = 72 * 60 * 60 * 1000;
export function noResponseWindowPassed(issue: Pick<FailedMeetup, "reportedAt">, nowMs = Date.now()): boolean {
  return typeof issue.reportedAt?.toMillis === "function" && nowMs - issue.reportedAt.toMillis() >= NO_RESPONSE_MS;
}

export function planPurchaseAction(
  conversation: Conversation,
  listing: Listing,
  actorId: string,
  action: PurchaseAction,
  now: Timestamp | FieldValue,
): PurchaseUpdate {
  const buyer = actorId === conversation.buyerId;
  const seller = actorId === conversation.sellerId;
  if (!actorId || (!buyer && !seller) || buyer === seller || !conversation.participantIds.includes(actorId)) {
    throw new Error("Only the buyer and seller can update this exchange.");
  }
  if (listing.id !== conversation.listingId || listing.ownerId !== conversation.sellerId) {
    throw new Error("This conversation does not match the furniture listing.");
  }
  const ownConfirmation = buyer ? "buyerConfirmedAt" : "sellerConfirmedAt";
  const otherConfirmed = buyer ? conversation.sellerConfirmedAt : conversation.buyerConfirmedAt;
  const issue = conversation.failedMeetup;
  const paused = Boolean(issue && !issue.resolvedAt);
  const anyConfirmed = Boolean(conversation.buyerConfirmedAt || conversation.sellerConfirmedAt);

  // Retrying a successful completion must not change its original timestamps.
  if (action.type === "confirm" && conversation.requestStatus === "completed"
    && conversation.buyerConfirmedAt && conversation.sellerConfirmedAt
    && listing.status === "sold" && listing.acceptedConversationId === conversation.id) {
    return { conversation: {} };
  }
  if (conversation.requestStatus !== "accepted" || listing.status !== "reserved"
    || listing.acceptedConversationId !== conversation.id) {
    throw new Error("This exchange is no longer the accepted reservation. Refresh and try again.");
  }

  switch (action.type) {
    case "confirm": {
      if (paused) throw new Error("Resolve the failed meetup together before confirming completion.");
      if (conversation[ownConfirmation]) return { conversation: {} };
      return {
        conversation: {
          [ownConfirmation]: now,
          ...(otherConfirmed ? { requestStatus: "completed", completedAt: now, completedBy: actorId } : {}),
        },
        ...(otherConfirmed ? { listing: { status: "sold" as const } } : {}),
      };
    }
    case "report-failed-meetup": {
      if (!Object.prototype.hasOwnProperty.call(failedMeetupReasons, action.reason)) {
        throw new Error("Choose a reason for the failed meetup.");
      }
      if (paused) throw new Error("A meetup issue is already awaiting agreement.");
      return { conversation: { failedMeetup: {
        reason: action.reason, reportedAt: now, reportedBy: actorId,
        buyerResolution: null, sellerResolution: null, resolution: null, resolvedAt: null,
      } } };
    }
    case "resolve-failed-meetup": {
      if (!issue || !paused) throw new Error("There is no unresolved meetup issue.");
      if (action.resolution !== "resume" && action.resolution !== "cancel") {
        throw new Error("Choose whether to resume or cancel the exchange.");
      }
      if (action.resolution === "cancel" && anyConfirmed) {
        throw new Error("Someone has confirmed the exchange. Discuss the issue before resuming; the item cannot be relisted here.");
      }
      const ownVote = buyer ? "buyerResolution" : "sellerResolution";
      const otherVote = buyer ? issue.sellerResolution : issue.buyerResolution;
      // If the other student never answers, the cancel vote stands on its own after NO_RESPONSE_MS.
      const nowMs = now instanceof Timestamp ? now.toMillis() : Date.now();
      const unanswered = action.resolution === "cancel" && otherVote == null && noResponseWindowPassed(issue, nowMs);
      if (issue[ownVote] === action.resolution && !unanswered) return { conversation: {} };
      const agreed = otherVote === action.resolution || unanswered;
      return {
        conversation: {
          failedMeetup: {
            ...issue, [ownVote]: action.resolution,
            resolution: agreed ? action.resolution : null,
            resolvedAt: agreed ? now : null,
          },
          ...(agreed && action.resolution === "cancel"
            ? { requestStatus: "cancelled", cancelledAt: now, cancelledBy: actorId } : {}),
        },
        ...(agreed && action.resolution === "cancel"
          ? { listing: { status: "available" as const, acceptedConversationId: deleteField() } } : {}),
      };
    }
    default:
      throw new Error("Unknown purchase confirmation action.");
  }
}

/** Connected-mode adapter. Transactions retry against fresh data on conflicts. */
export async function updatePurchaseConfirmation(conversationId: string, action: PurchaseAction): Promise<void> {
  const { auth, db } = getFirebase();
  const user = auth.currentUser;
  if (!user || !hasUcDavisAccess((await user.getIdTokenResult()).claims)) {
    throw new Error("Sign in with UC Davis Google to continue.");
  }
  await commitPurchaseAction(db, user.uid, conversationId, action);
}

/** Uses the supplied authenticated Firestore client; security rules remain authoritative. */
export async function commitPurchaseAction(db: Firestore, actorId: string, conversationId: string, action: PurchaseAction): Promise<void> {
  const conversationRef = doc(db, "conversations", conversationId);
  for (let attempt = 0; attempt < 2; attempt++) {
    let observed: Conversation | undefined;
    try {
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(conversationRef);
        if (!snapshot.exists()) throw new Error("This conversation is no longer available.");
        const conversation = { ...snapshot.data(), id: snapshot.id } as Conversation;
        observed = conversation;
        const listingRef = doc(db, "listings", conversation.listingId);
        const listingSnapshot = await transaction.get(listingRef);
        if (!listingSnapshot.exists()) throw new Error("This furniture listing is no longer available.");
        const listing = { ...listingSnapshot.data(), id: listingSnapshot.id } as Listing;
        const changes = planPurchaseAction(conversation, listing, actorId, action, serverTimestamp());
        if (Object.keys(changes.conversation).length) transaction.update(conversationRef, changes.conversation);
        if (changes.listing) transaction.update(listingRef, changes.listing);
      });
      return;
    } catch (error) {
      // Rules can reject an outdated first-confirmation patch before the SDK sees
      // a transaction conflict. Retry once ONLY if the other confirmation appeared.
      if (attempt !== 0 || action.type !== "confirm" || !observed
        || (error as { code?: string }).code !== "permission-denied") throw error;
      const own = actorId === observed.buyerId ? "buyerConfirmedAt" : "sellerConfirmedAt";
      const other = actorId === observed.buyerId ? "sellerConfirmedAt" : "buyerConfirmedAt";
      if (observed[other]) throw error;
      const latest = (await getDoc(conversationRef)).data() as Conversation | undefined;
      if (!latest || latest.requestStatus !== "accepted" || !latest[other] || latest[own]
        || latest.buyerId !== observed.buyerId || latest.sellerId !== observed.sellerId
        || latest.listingId !== observed.listingId || (latest.failedMeetup && !latest.failedMeetup.resolvedAt)) throw error;
    }
  }
}

/** Apply the same validated transition to both preview records before updating UI. */
export function applyPreviewPurchaseAction(conversation: Conversation, listing: Listing, actorId: string, action: PurchaseAction, now = Timestamp.now()) {
  const changes = planPurchaseAction(conversation, listing, actorId, action, now);
  const nextConversation = { ...conversation, ...changes.conversation } as Conversation;
  const nextListing = { ...listing, ...changes.listing } as Listing;
  if (changes.listing?.status === "available") delete nextListing.acceptedConversationId;
  return { conversation: nextConversation, listing: nextListing };
}

/** JSON browser storage loses Timestamp prototypes; live Firestore snapshots do not. */
export function restorePreviewConversation(conversation: Conversation): Conversation {
  function timestamp(value: unknown): Timestamp | null {
    if (value == null) return null;
    if (value instanceof Timestamp) return value;
    if (typeof value === "object" && "seconds" in value && "nanoseconds" in value
      && typeof value.seconds === "number" && typeof value.nanoseconds === "number") {
      return new Timestamp(value.seconds, value.nanoseconds);
    }
    throw new Error("Invalid preview confirmation timestamp.");
  }
  const restored = { ...conversation };
  for (const key of ["buyerConfirmedAt", "sellerConfirmedAt", "completedAt", "cancelledAt"] as const) {
    if (key in conversation) restored[key] = timestamp(conversation[key]);
  }
  if (conversation.failedMeetup) {
    const reportedAt = timestamp(conversation.failedMeetup.reportedAt);
    if (!reportedAt) throw new Error("Missing preview meetup report timestamp.");
    restored.failedMeetup = { ...conversation.failedMeetup, reportedAt, resolvedAt: timestamp(conversation.failedMeetup.resolvedAt) };
  }
  return restored;
}

