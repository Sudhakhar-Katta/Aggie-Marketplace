// Shared by the seller form and the server. The prompts and Claude requests are in
// price-suggestions-server.ts, so they never reach the browser.

export type DriverEffect = "raises" | "lowers" | "widens_range";
/** One detail that moved the price, as Claude gave it. `feature` is one of the record's 15 fields. */
export interface PriceDriver { feature: string; effect: DriverEffect; note: string }
/** What a seller sees. Never saved, never put on the listing, never shown to buyers. Drivers keep Claude's order, most important first. */
export interface PriceSuggestion { low: number; typical: number; high: number; reason: string; drivers: PriceDriver[] }
/** Whether the feature is on, and whether its route sends the seller's first photo. */
export interface PriceFeature { enabled: boolean; photo: boolean }
export const priceFeatureOff: PriceFeature = { enabled: false, photo: false };
export const PRICE_UNAVAILABLE = "Price guides aren't available right now. You can still choose your own price.";
export const PRICE_DETAILS_NEEDED = "Add a title (5-100 characters) and a description (20-2,000 characters) first.";

const dollars = (amount: number) => `$${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(amount)}`;
/**
 * The guide's headline. It makes no claim about how often the price falls in the range: Claude was asked for an
 * 8-in-10 range, but in the PC's comparison its range held only 72% of prices.
 */
export function priceGuideHeadline({ low, typical, high }: PriceSuggestion): string {
  return `Rough guide: about ${dollars(typical)} (range ${dollars(low)}–${dollars(high)})`;
}

/** Shown under every guide. */
export const PRICE_GUIDE_NOTE = "This is a rough guide from Claude. It hasn’t been checked against Davis prices. You choose the price.";

/** Plain-English names for the record's 15 fields (FIELDS in price-record.ts), for "What moved the price". */
export const FIELD_LABELS: Readonly<Record<string, string>> = {
  item_type: "Type of item",
  sub_type: "Specific type",
  piece_count: "Number of pieces",
  size_class: "Size",
  dimensions_in: "Dimensions",
  visible_material: "Material in photos",
  stated_material: "Material (as described)",
  visible_condition: "Condition in photos",
  stated_condition: "Condition (as described)",
  defects: "Wear or damage",
  completeness: "Missing parts",
  features: "Features",
  assembly_required: "Assembly needed",
  age_years: "Age",
  brand: "Brand",
};
export const EFFECT_LABELS: Readonly<Record<DriverEffect, string>> = { raises: "pushes it up", lowers: "pushes it down", widens_range: "makes the range wider" };

/**
 * App rule: a driver's note is Claude's free text, so it's shown on one line and cut to at most this many
 * characters, ending in "…". The hand-off asks for "a few words".
 */
export const DRIVER_NOTE_MAX = 100;
export function capNote(note: string): string {
  const characters = Array.from(note.replace(/\s+/g, " ").trim());
  return characters.length <= DRIVER_NOTE_MAX ? characters.join("") : `${characters.slice(0, DRIVER_NOTE_MAX - 1).join("").trimEnd()}…`;
}

/** One line of "What moved the price", for example "Condition in photos: pushes it down (visible stain on the seat)". */
export function driverLine({ feature, effect, note }: PriceDriver): string {
  return `${FIELD_LABELS[feature] ?? feature}: ${EFFECT_LABELS[effect]}${note ? ` (${note})` : ""}`;
}

/** The form's own limits for the title and description, checked before anything is sent. */
export function priceDetailsProblem(title: string, description: string): string | null {
  const titleLength = title.trim().length, descriptionLength = description.trim().length;
  return titleLength < 5 || titleLength > 100 || descriptionLength < 20 || descriptionLength > 2000 ? PRICE_DETAILS_NEEDED : null;
}
