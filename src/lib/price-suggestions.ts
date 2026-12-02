// Shared by the seller form and the server. The prompts and Claude requests are in
// price-suggestions-server.ts, so they never reach the browser.

/** What a seller sees. Never saved, never put on the listing, never shown to buyers. */
export interface PriceSuggestion { low: number; typical: number; high: number; reason: string }
/** Whether the feature is on, and whether its route sends the seller's first photo. */
export interface PriceFeature { enabled: boolean; photo: boolean }
export const priceFeatureOff: PriceFeature = { enabled: false, photo: false };
export const PRICE_UNAVAILABLE = "Price guides aren't available right now. You can still choose your own price.";
export const PRICE_DETAILS_NEEDED = "Add a title (5-100 characters) and a description (20-2,000 characters) first.";

/** The form's own limits for the title and description, checked before anything is sent. */
export function priceDetailsProblem(title: string, description: string): string | null {
  const titleLength = title.trim().length, descriptionLength = description.trim().length;
  return titleLength < 5 || titleLength > 100 || descriptionLength < 20 || descriptionLength > 2000 ? PRICE_DETAILS_NEEDED : null;
}
