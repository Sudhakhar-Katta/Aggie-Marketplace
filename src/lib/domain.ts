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
  if (!areas.some(area => area === input.area)) return "Choose a general pickup area.";
  if (!input.dimensions.trim() || input.dimensions.length > 100) return "Add item dimensions (up to 100 characters).";
  return null;
}
export function filterPriceError(filters: Pick<ShoppingFilters, 'minPrice' | 'maxPrice'>): string | null {
  if ([filters.minPrice, filters.maxPrice].some(value => value != null && (!Number.isFinite(value) || value < 0 || value > 10000))) return 'Enter a price between $0 and $10,000.';
  if (filters.minPrice != null && filters.maxPrice != null && filters.minPrice > filters.maxPrice) return 'Minimum price must not exceed maximum price.';
  return null;
}
export function matchesShoppingFilters(item: Listing, filters: ShoppingFilters): boolean {
  return !filterPriceError(filters) && item.status === 'available'
    && (filters.category === 'All furniture' || item.category === filters.category)
    && (filters.minPrice == null || item.price >= filters.minPrice)
    && (filters.maxPrice === null || item.price <= filters.maxPrice)
    && (!filters.condition || item.condition === filters.condition)
    && (!filters.area || item.area === filters.area);
}
export function filterListings(listings: Listing[], filters: Filters, saved: string[] = []): Listing[] {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = listings.filter(item => matchesShoppingFilters(item, filters)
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
export function canTransition(status: RequestStatus, next: RequestStatus, role: "buyer" | "seller"): boolean {
  if (role === "buyer") return (status === "none" && next === "pending") || (status === "pending" && next === "cancelled") || (status === "accepted" && next === "completed");
  return status === "pending" && (next === "accepted" || next === "declined");
}
