import type { Timestamp } from "firebase/firestore";

export const categories = ["All furniture", "Seating", "Desks & tables", "Beds", "Storage", "Lighting"] as const;
export const conditions = ["Like new", "Good", "Fair"] as const;
export const areas = ["Central Davis", "North Davis", "South Davis", "West Davis", "On campus"] as const;
export type Category = Exclude<(typeof categories)[number], "All furniture">;
export type Condition = (typeof conditions)[number];
export type ListingStatus = "available" | "reserved" | "sold";
export interface Listing {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  price: number;
  category: Category;
  condition: Condition;
  /** Set only when the condition is Claude's estimate from the photos. Missing when the seller chose it. */
  conditionSource?: "ai-estimate";
  area: string;
  dimensions: string;
  imageUrls: string[];
  status: ListingStatus;
  createdAt: number;
  acceptedConversationId?: string;
  /** Hidden while a moderator reviews reports. Only the owner and admins can still see it. */
  hidden: boolean;
  /** Open reports from different students; at REPORTS_TO_HIDE the listing is hidden automatically. */
  reportCount: number;
}
export const REPORTS_TO_HIDE = 3;
export type ReportStatus = "open" | "dismissed" | "actioned";
export interface Report { id: string; reporterId: string; listingId: string; reason: string; createdAt: number; status: ReportStatus }
/** Report document id: one report per student per listing (enforced by firestore.rules). */
export const reportId = (listingId: string, uid: string) => `${listingId}_${uid}`;
/** What a new report does to the listing: count +1, hide at the threshold, never un-hide. */
export function afterReport(listing: Pick<Listing, "hidden" | "reportCount">): Pick<Listing, "hidden" | "reportCount"> {
  const reportCount = listing.reportCount + 1;
  return { reportCount, hidden: listing.hidden || reportCount >= REPORTS_TO_HIDE };
}
export type ListingInput = Pick<Listing, "title" | "description" | "price" | "category" | "condition" | "conditionSource" | "area" | "dimensions">;
/** Shown to buyers wherever an AI-estimated condition appears. */
export const AI_CONDITION_NOTE = "AI estimate: confirm condition with the seller";
/** The form's condition choice: not chosen yet, the seller's own rating, or Claude's estimate. */
export type ConditionChoice = "" | Condition | "ai-estimate";
/** Turns the form's choice into saved fields, or null if there's nothing to save yet. */
export function resolveCondition(choice: ConditionChoice, estimate?: Condition): Pick<ListingInput, "condition" | "conditionSource"> | null {
  if (choice === "ai-estimate") return estimate ? { condition: estimate, conditionSource: "ai-estimate" } : null;
  return choice ? { condition: choice } : null;
}
/** Keeps the AI flag only if this save includes it. Otherwise, the field is left out, because Firestore rejects undefined. */
export function withConditionSource(listing: Listing, input: ListingInput): Listing {
  const { conditionSource: ignored, ...rest } = listing; void ignored;
  return input.conditionSource ? { ...rest, conditionSource: input.conditionSource } : rest;
}
export interface ShoppingFilters {
  category: string;
  maxPrice: number | null;
  minPrice?: number | null;
  condition: string;
  area: string;
}
export interface Filters extends ShoppingFilters {
  search: string;
  sort: "recommended" | "price-asc" | "price-desc" | "newest";
}
export const defaultShoppingFilters: ShoppingFilters = { category: "All furniture", maxPrice: null, condition: "", area: "" };
export const defaultFilters: Filters = { ...defaultShoppingFilters, search: "", sort: "recommended" };
export type RequestStatus = "none" | "pending" | "accepted" | "declined" | "cancelled" | "completed";
export const failedMeetupReasons = {
  "no-show": "Someone did not arrive",
  "needs-rescheduling": "We need another meetup time",
  "item-concern": "There was a problem with the furniture",
  "payment-unresolved": "The agreed payment was not completed",
  other: "Another issue prevented the exchange",
} as const;
export type FailedMeetupReason = keyof typeof failedMeetupReasons;
export type MeetupResolution = "resume" | "cancel";
export interface FailedMeetup {
  reason: FailedMeetupReason;
  reportedAt: Timestamp;
  reportedBy: string;
  buyerResolution: MeetupResolution | null;
  sellerResolution: MeetupResolution | null;
  resolution: MeetupResolution | null;
  resolvedAt: Timestamp | null;
}
export type PurchaseAction =
  | { type: "confirm" }
  | { type: "report-failed-meetup"; reason: FailedMeetupReason }
  | { type: "resolve-failed-meetup"; resolution: MeetupResolution };
export interface Conversation {
  id: string;
  listingId: string;
  listingTitle: string;
  buyerId: string;
  sellerId: string;
  participantIds: string[];
  buyerName: string;
  sellerName: string;
  createdAt: number;
  requestStatus: RequestStatus;
  // Inbox preview and read state, written together with each new message (all optional for older chats).
  lastMessageId?: string;
  lastMessageText?: string;
  lastMessageAt?: number;
  lastSenderId?: string;
  buyerReadAt?: number;
  sellerReadAt?: number;
  buyerConfirmedAt?: Timestamp | null;
  sellerConfirmedAt?: Timestamp | null;
  completedAt?: Timestamp | null;
  /** Participant who supplied the second confirmation. */
  completedBy?: string | null;
  cancelledAt?: Timestamp | null;
  cancelledBy?: string | null;
  /** Latest failed meetup; unresolved reports pause confirmation. */
  failedMeetup?: FailedMeetup | null;
}
export interface Message { id: string; senderId: string; text: string; createdAt: number }
/**
 * `demoExchanges/{listingId}`: a made-up chat for a sold demo listing, written only by the server (Admin SDK).
 * Messages stay in this array, never in a `messages` subcollection, so the trust chat monitor never reads them.
 */
export interface DemoExchange {
  listingId: string; buyerName: string; sellerName: string; completedAt: number;
  messages: { from: "buyer" | "seller"; text: string; createdAt: number }[];
}
export function priceLabel(price: number): string {
  return price === 0 ? "Free" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: price % 1 ? 2 : 0 }).format(price);
}
export function validateListing(input: ListingInput): string | null {
  if (input.title.trim().length < 5 || input.title.trim().length > 100) return "Use a title between 5 and 100 characters.";
  if (input.description.trim().length < 20 || input.description.trim().length > 2000) return "Describe your item in 20–2,000 characters.";
  if (!Number.isFinite(input.price) || input.price < 0 || input.price > 10000 || Math.abs(Math.round(input.price * 100) - input.price * 100) > 0.000001) return "Enter a price from $0 to $10,000, with up to two decimal places.";
  if (!categories.slice(1).includes(input.category)) return "Choose a furniture category.";
  if (!conditions.includes(input.condition)) return "Choose the item's condition.";
  if (!areas.some(area => area === input.area)) return "Choose a general pickup area.";
  if (!input.dimensions.trim() || input.dimensions.length > 100) return "Add item dimensions (up to 100 characters).";
  return null;
}
/** Checked when saving, and before photos are sent to Claude. */
export function validatePhotos(files: Pick<File, "type" | "size">[], hasSavedPhotos: boolean): string | null {
  if (files.length > 4 || files.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)) return "Use up to four JPG, PNG, or WebP photos, each under 5 MB.";
  if (!files.length && !hasSavedPhotos) return "Add at least one photo of your furniture.";
  return null;
}
export function filterPriceError(filters: Pick<ShoppingFilters, 'minPrice' | 'maxPrice'>): string | null {
  if ([filters.minPrice, filters.maxPrice].some(value => value != null && (!Number.isFinite(value) || value < 0 || value > 10000))) return 'Enter a price between $0 and $10,000.';
  if (filters.minPrice != null && filters.maxPrice != null && filters.minPrice > filters.maxPrice) return 'Minimum price must not exceed maximum price.';
  return null;
}
/** `soldExamples`: Browse only. Sold listings with these IDs (the ones with a `demoExchanges` doc) still match. */
export function matchesShoppingFilters(item: Listing, filters: ShoppingFilters, soldExamples?: ReadonlySet<string>): boolean {
  return !filterPriceError(filters) && (item.status === 'available' || (item.status === 'sold' && !!soldExamples?.has(item.id))) && !item.hidden
    && (filters.category === 'All furniture' || item.category === filters.category)
    && (filters.minPrice == null || item.price >= filters.minPrice)
    && (filters.maxPrice === null || item.price <= filters.maxPrice)
    && (!filters.condition || item.condition === filters.condition)
    && (!filters.area || item.area === filters.area);
}
export function filterListings(listings: Listing[], filters: Filters, saved: string[] = [], soldExamples?: ReadonlySet<string>): Listing[] {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = listings.filter(item => matchesShoppingFilters(item, filters, soldExamples)
    && terms.every(term => `${item.title} ${item.description} ${item.category}`.toLowerCase().includes(term))
  );
  const preferred = new Set(listings.filter(item => saved.includes(item.id)).map(item => item.category));
  return results.sort((a, b) => {
    if (filters.sort === "price-asc") return a.price - b.price || b.createdAt - a.createdAt;
    if (filters.sort === "price-desc") return b.price - a.price || b.createdAt - a.createdAt;
    if (filters.sort === "newest") return b.createdAt - a.createdAt;
    return Number(preferred.has(b.category)) - Number(preferred.has(a.category)) || a.price - b.price || b.createdAt - a.createdAt;
  });
}
/** What Browse and /saved show: no blocked sellers' listings, plus sold listings that have an example chat. */
export function browseListings(listings: Listing[], filters: Filters, options: { saved: string[]; blocked: string[]; savedOnly?: boolean; soldExamples: ReadonlySet<string> }): Listing[] {
  const { saved, blocked, savedOnly = false, soldExamples } = options;
  return filterListings(listings.filter(item => !blocked.includes(item.ownerId) && (!savedOnly || saved.includes(item.id))), filters, saved, soldExamples);
}
export function canTransition(status: RequestStatus, next: RequestStatus, role: "buyer" | "seller"): boolean {
  // Accepted exchanges complete only through the two-party confirmation flow.
  if (role === "buyer") return (status === "none" && next === "pending") || (status === "pending" && next === "cancelled");
  return status === "pending" && (next === "accepted" || next === "declined");
}
// Pickup only: chat messages that ask to ship, mail or deliver an item are rejected.
// Enforced here (friendly error) and in firestore.rules (cannot be bypassed); a unit test keeps the two in sync.
// Each entry is a regular expression that works the same in JavaScript and in the rules (RE2), matched on lowercase text.
// Separators like "d.e.l.i.v.e.r" or "s-h-i-p" are allowed between letters, and common misspellings are covered.
// Past tense ("shipped", "delivered") stays allowed: it describes the item, not a request.
const gap = "[.*_-]?";
const spelled = (letters: string) => letters.split("").join(gap);
export const shippingTerms = [
  `${spelled("shi")}(?:${gap}p){1,2}(?:${gap}(?:ing|in))?`, // ship, shipping, shiping, s.h.i.p
  "s h i p",
  `${spelled("del")}${gap}[iy]?${gap}e?${gap}v${gap}[aei]?${gap}r(?:${gap}(?:y|ing|in))?`, // deliver, delivery, delivr, delievery, delivary, d.e.l.i.v.e.r
  "d e l i v e r",
  "courier", "fedex", "usps", "dhl", "doordash", "postmates",
  "by ups", "via ups", "mail it", "mail me", "send it to", "send it via",
  "drop it off", "drop (?:it )?off at my", "bring it (?:over|by|to (?:me|my (?:place|apartment|apt|house|dorm|room|door)))",
] as const;
export const shippingRulesPattern = `(?s).*\\b(${shippingTerms.map(term => term.replace(/ /g, "\\s+")).join("|")})\\b.*`;
const shippingPattern = new RegExp(shippingRulesPattern.replace("(?s)", ""), "is");
export function checkMessage(text: string): string | null {
  const body = text.trim();
  if (!body || body.length > 2000) return "Messages must be 1–2,000 characters.";
  if (shippingPattern.test(body.toLowerCase())) return "This marketplace is pickup only. Shipping, mailing and delivery aren’t allowed, so please agree on a public campus meetup instead.";
  return null;
}

// Burst limit for chat messages, per conversation, checked in the app before sending.
export const MESSAGE_BURST = { count: 10, windowMs: 30_000 } as const;
export const messageBurstNotice = "You’re sending messages quickly. Wait a few seconds, then try again.";
/** Whether another message may go out now, given the times this student's recent messages in this chat were sent. */
export function withinMessageBurst(recentSends: number[], now: number, limit: { count: number; windowMs: number } = MESSAGE_BURST): boolean {
  return recentSends.filter(at => now - at < limit.windowMs).length < limit.count;
}

/** A plain sentence for a message the server refused. Never shows Firebase's own text, and never says "blocked". */
export function sendFailureMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? "";
  if (code === "permission-denied" || code === "firestore/permission-denied") return "This message couldn’t be sent. This chat isn’t accepting new messages.";
  if (code === "unavailable" || code === "firestore/unavailable") return "This message couldn’t be sent. Check your connection and try again.";
  return "This message couldn’t be sent. Please try again.";
}

// ---- In-app messaging helpers ----
export const PREVIEW_LENGTH = 80;
export function readField(conversation: Conversation, uid: string): "buyerReadAt" | "sellerReadAt" {
  return uid === conversation.buyerId ? "buyerReadAt" : "sellerReadAt";
}
/** A conversation is unread when the latest message came from the other student after you last opened it. */
export function isUnread(conversation: Conversation, uid: string): boolean {
  if (!conversation.lastMessageAt || !conversation.lastSenderId || conversation.lastSenderId === uid) return false;
  return conversation.lastMessageAt > (conversation[readField(conversation, uid)] ?? 0);
}
export function unreadCount(conversations: Conversation[], uid: string): number {
  return conversations.filter(conversation => conversation.participantIds.includes(uid) && isUnread(conversation, uid)).length;
}
export function lastActivity(conversation: Conversation): number {
  return Math.max(conversation.lastMessageAt ?? 0, conversation.createdAt);
}
/** Newest activity first, so active chats stay at the top of the inbox. */
export function sortConversations(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => lastActivity(b) - lastActivity(a));
}
export function previewText(conversation: Conversation, uid: string): string {
  if (!conversation.lastMessageText) return "No messages yet";
  const text = conversation.lastMessageText.replace(/\s+/g, " ").trim();
  const short = text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH - 1).trimEnd()}…` : text;
  return conversation.lastSenderId === uid ? `You: ${short}` : short;
}
function startOfDay(time: number): number { const day = new Date(time); day.setHours(0, 0, 0, 0); return day.getTime(); }
/** "Today", "Yesterday", or a short date, used for date separators in the chat. */
export function dayLabel(time: number, now = Date.now()): string {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Date(time).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(new Date(time).getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}) });
}
/** Time for the conversation list: a clock time today, otherwise the day label. */
export function shortTime(time: number, now = Date.now()): string {
  return dayLabel(time, now) === "Today" ? new Date(time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : dayLabel(time, now).replace(/^\w+, /, "");
}
export function groupByDay<T extends { createdAt: number }>(items: T[], now = Date.now()): { label: string; items: T[] }[] {
  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const label = dayLabel(item.createdAt, now);
    if (groups.at(-1)?.label === label) groups.at(-1)!.items.push(item); else groups.push({ label, items: [item] });
  }
  return groups;
}
/** One-tap starters. They fill the box (never auto-send) and must pass checkMessage. */
export const quickReplies = {
  buyer: ["Hi! Is this still available?", "Could I pick it up this week?", "Could you share the exact dimensions?", "Would you take a little less?"],
  seller: ["Yes, it’s still available!", "When works for you to pick it up?", "Sorry, it’s no longer available."],
} as const;
