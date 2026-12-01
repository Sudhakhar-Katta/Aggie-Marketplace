// Turns what happened in a real exchange into trustEvents for the Python trust agent (ml/trust/).
// Pure planner shared by /api/trust/events (the only writer, via the Admin SDK) and its unit tests.
// Event ids are deterministic, so syncing twice or double-submitting a form never creates duplicates.
import { conditions, type Condition } from "./domain.ts";
import { userReportReasons, type TrustEvent, type UserReportReason } from "./trust.ts";

export const receivedConditions = [...conditions, "Poor"] as const;
export type ReceivedCondition = (typeof receivedConditions)[number];

export type TrustEventInput =
  /** Record what the conversation's state already proves: a completed exchange, or a reported failed meetup. */
  | { kind: "sync" }
  /** Post-meetup questions. Condition and price change are the buyer's to answer. */
  | { kind: "feedback"; feltSafe: boolean; receivedCondition?: ReceivedCondition; demandedPrice?: number }
  | { kind: "report"; reason: UserReportReason; note?: string };

/** The parts of a conversation the planner needs, with timestamps as epoch ms. */
export interface TrustConversation {
  id: string; listingId: string; buyerId: string; sellerId: string; participantIds: string[];
  /** When Firestore created the chat. Don't use the chat's own createdAt, because it comes from the buyer's browser. */
  startedAtMs: number;
  requestStatus: string;
  failedMeetup?: { reason: string; reportedBy: string; reportedAtMs: number; resolution?: string | null } | null;
}
export interface TrustListing { price: number; condition: Condition; /** Only set when the server's records confirm that Claude estimated the condition. */ conditionSource?: "ai-estimate" }
/**
 * The parts of a saved listing the planner needs. A seller could set the AI flag themselves, so it only counts if the
 * server saved the same rating for this listing and seller (aiEstimates) before the buyer started the chat. Don't use a
 * later time, because the seller controls when a request is accepted and could get a rating after meeting the buyer.
 * Keep this the same as has_ai_estimate() in ml/trust/events.py.
 */
export function toTrustListing(data: Record<string, unknown>, estimates: Record<string, unknown>[], conversation: TrustConversation): TrustListing {
  const confirmed = data.conditionSource === "ai-estimate" && estimates.some(saved => saved.listingId === conversation.listingId
    && saved.sellerId === conversation.sellerId && saved.condition === data.condition
    && typeof saved.createdAt === "number" && saved.createdAt < conversation.startedAtMs);
  return { price: data.price as number, condition: data.condition as Condition, ...(confirmed ? { conditionSource: "ai-estimate" } : {}) };
}
export interface TrustPlan { events: TrustEvent[]; subjects: string[] }

export class TrustInputError extends Error {}

/** Parse an untrusted request body into an input, or throw TrustInputError. */
export function parseTrustInput(body: unknown): TrustEventInput {
  const value = (body ?? {}) as Record<string, unknown>;
  if (value.kind === "sync") return { kind: "sync" };
  if (value.kind === "feedback") {
    if (typeof value.feltSafe !== "boolean") throw new TrustInputError("Tell us whether you felt safe.");
    const input: TrustEventInput = { kind: "feedback", feltSafe: value.feltSafe };
    if (value.receivedCondition != null) {
      if (!(receivedConditions as readonly unknown[]).includes(value.receivedCondition)) throw new TrustInputError("Choose the condition you received.");
      input.receivedCondition = value.receivedCondition as ReceivedCondition;
    }
    if (value.demandedPrice != null) {
      if (typeof value.demandedPrice !== "number" || !Number.isFinite(value.demandedPrice) || value.demandedPrice < 0 || value.demandedPrice > 10000) throw new TrustInputError("Enter the price they asked for at pickup.");
      input.demandedPrice = Math.round(value.demandedPrice * 100) / 100;
    }
    return input;
  }
  if (value.kind === "report") {
    if (typeof value.reason !== "string" || !Object.prototype.hasOwnProperty.call(userReportReasons, value.reason)) throw new TrustInputError("Choose a reason for the report.");
    const note = typeof value.note === "string" ? value.note.trim() : "";
    if (note.length > 1000) throw new TrustInputError("Keep the note under 1,000 characters.");
    return { kind: "report", reason: value.reason as UserReportReason, ...(note ? { note } : {}) };
  }
  throw new TrustInputError("Unknown trust event.");
}

export function planTrustEvents(conversation: TrustConversation, listing: TrustListing | null, callerId: string, input: TrustEventInput, now: number): TrustPlan {
  const { id: cid, buyerId, sellerId } = conversation;
  if (!callerId || buyerId === sellerId || (callerId !== buyerId && callerId !== sellerId) || !conversation.participantIds.includes(callerId)) {
    throw new TrustInputError("Only the buyer and seller can do that.");
  }
  const other = callerId === buyerId ? sellerId : buyerId;
  const roleOf = (uid: string) => (uid === sellerId ? "seller" as const : "buyer" as const);
  const base = (subjectId: string, actorId: string, createdAt = now) => ({
    subjectId, actorId, role: roleOf(subjectId), conversationId: cid, listingId: conversation.listingId, createdAt, source: "app" as const, demo: false,
  });
  const agreedPrice = listing?.price ?? 0;
  const events: TrustEvent[] = [];
  const issue = conversation.failedMeetup;

  if (input.kind === "sync") {
    if (conversation.requestStatus === "completed") {
      for (const subject of [sellerId, buyerId]) {
        const actor = subject === sellerId ? buyerId : sellerId;
        events.push({ id: `${cid}_completed_${subject}`, type: "exchange-completed", agreedPrice, finalPrice: agreedPrice, ...base(subject, actor) });
      }
    }
    if (issue && issue.reportedBy && [buyerId, sellerId].includes(issue.reportedBy)) {
      const absent = issue.reportedBy === buyerId ? sellerId : buyerId;
      if (issue.reason === "no-show") {
        events.push({ id: `${cid}_noshow_${issue.reportedAtMs}`, type: "no-show", ...base(absent, issue.reportedBy, issue.reportedAtMs) });
      } else if (issue.reason === "payment-unresolved" && issue.reportedBy === sellerId) {
        events.push({ id: `${cid}_payment_${issue.reportedAtMs}`, type: "payment-failed", ...base(buyerId, sellerId, issue.reportedAtMs) });
      }
    }
  } else if (input.kind === "feedback") {
    const met = conversation.requestStatus === "completed" || Boolean(issue && issue.reason !== "no-show");
    if (!met) throw new TrustInputError("You can rate the meetup after it happens.");
    const buyer = callerId === buyerId;
    if (!buyer && (input.receivedCondition || input.demandedPrice != null)) throw new TrustInputError("Only the buyer can rate the item's condition or the pickup price.");
    events.push({ id: `${cid}_safety_${callerId}`, type: "safety-feedback", feltSafe: input.feltSafe, ...base(other, callerId) });
    if (buyer && input.receivedCondition) {
      if (!listing) throw new TrustInputError("This listing is no longer available to compare.");
      // The seller didn't choose an AI-estimated condition, so a mismatch isn't scored against them.
      if (listing.conditionSource !== "ai-estimate") events.push({ id: `${cid}_condition_${callerId}`, type: "condition-feedback", listedCondition: listing.condition, receivedCondition: input.receivedCondition, ...base(sellerId, callerId) });
    }
    if (buyer && input.demandedPrice != null) {
      if (input.demandedPrice <= agreedPrice) throw new TrustInputError(`That's not more than the listed price of $${agreedPrice}.`);
      events.push({ id: `${cid}_price_${callerId}`, type: "price-change-at-pickup", agreedPrice, demandedPrice: input.demandedPrice, ...base(sellerId, callerId) });
    }
  } else {
    events.push({ id: `${cid}_report_${input.reason}_${callerId}`, type: "user-report", reason: input.reason, ...(input.note ? { note: input.note } : {}),
      ...(input.reason === "condition-misrepresented" && other === sellerId && listing?.conditionSource === "ai-estimate" ? { conditionSource: "ai-estimate" as const } : {}),
      ...base(other, callerId) });
  }
  return { events, subjects: [...new Set(events.map(event => event.subjectId))] };
}
