export const categories = ["All furniture", "Seating", "Desks & tables", "Beds", "Storage", "Lighting"] as const;
export const conditions = ["Like new", "Good", "Fair"] as const;
// Public, well-trafficked campus spots. Sellers pick one; exact home addresses are never collected.
// Keep in sync with the `area` list in firestore.rules (tests/domain.test.ts checks this).
export const meetupSpots = ["Shields Library entrance", "Memorial Union (MU) plaza", "ARC entrance", "The Silo", "Tercero Residence Halls", "UC Davis Police Dept. lobby"] as const;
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
  if (!meetupSpots.some(spot => spot === input.area)) return "Choose a public meetup spot.";
  if (!input.dimensions.trim() || input.dimensions.length > 100) return "Add item dimensions (up to 100 characters).";
  return null;
}
export function filterListings(listings: Listing[], filters: Filters, saved: string[] = []): Listing[] {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = listings.filter(item => item.status === "available" && !item.hidden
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
  if (role === "buyer") return (status === "none" && next === "pending") || (status === "pending" && next === "cancelled") || (status === "accepted" && next === "completed");
  return status === "pending" && (next === "accepted" || next === "declined");
}
// Pickup only: chat messages that ask to ship, mail or deliver an item are rejected.
// Enforced here (friendly error) and in firestore.rules (cannot be bypassed); a unit test keeps the two in sync.
export const shippingTerms = ["ship", "ships", "shipped", "shipping", "deliver", "delivers", "delivered", "delivering", "delivery", "deliveries", "courier", "fedex", "usps", "dhl", "by ups", "via ups", "mail it", "mail me", "send it to", "send it via"] as const;
export const shippingRulesPattern = `(?s).*\\b(${shippingTerms.map(term => term.replace(/ /g, "\\s+")).join("|")})\\b.*`;
const shippingPattern = new RegExp(shippingRulesPattern.replace("(?s)", ""), "is");
export function checkMessage(text: string): string | null {
  const body = text.trim();
  if (!body || body.length > 2000) return "Messages must be 1–2,000 characters.";
  if (shippingPattern.test(body.toLowerCase())) return "This marketplace is pickup only. Shipping, mailing and delivery aren’t allowed, so please agree on a public campus meetup instead.";
  return null;
}
