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
  area: string;
  dimensions: string;
  imageUrls: string[];
  status: ListingStatus;
  createdAt: number;
  acceptedConversationId?: string;
}
export type ListingInput = Pick<Listing, "title" | "description" | "price" | "category" | "condition" | "area" | "dimensions">;
export interface Filters {
  search: string;
  category: string;
  maxPrice: number | null;
  condition: string;
  area: string;
  sort: "recommended" | "price-asc" | "price-desc" | "newest";
}
export const defaultFilters: Filters = { search: "", category: "All furniture", maxPrice: null, condition: "", area: "", sort: "recommended" };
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
export function isStudent(email: string | null | undefined, verified: boolean): boolean {
  return verified && /^[^\s@]+@ucdavis\.edu$/i.test(email ?? "");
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
export function filterListings(listings: Listing[], filters: Filters, saved: string[] = []): Listing[] {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = listings.filter(item => item.status === "available"
    && terms.every(term => `${item.title} ${item.description} ${item.category}`.toLowerCase().includes(term))
    && (filters.category === "All furniture" || item.category === filters.category)
    && (filters.maxPrice === null || item.price <= filters.maxPrice)
    && (!filters.condition || item.condition === filters.condition)
    && (!filters.area || item.area === filters.area));
  const preferred = new Set(listings.filter(item => saved.includes(item.id)).map(item => item.category));
  return results.sort((a, b) => {
    if (filters.sort === "price-asc") return a.price - b.price || b.createdAt - a.createdAt;
    if (filters.sort === "price-desc") return b.price - a.price || b.createdAt - a.createdAt;
    if (filters.sort === "newest") return b.createdAt - a.createdAt;
    return Number(preferred.has(b.category)) - Number(preferred.has(a.category)) || a.price - b.price || b.createdAt - a.createdAt;
  });
}
export function canTransition(status: RequestStatus, next: RequestStatus, role: "buyer" | "seller"): boolean {
  // Accepted exchanges complete only through the two-party confirmation flow.
  if (role === "buyer") return (status === "none" && next === "pending") || (status === "pending" && next === "cancelled");
  return status === "pending" && (next === "accepted" || next === "declined");
}
