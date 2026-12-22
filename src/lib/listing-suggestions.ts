// Shared by the seller form and the server. The prompt and Claude request are in
// listing-suggestions-server.ts, so they never reach the browser.
import { conditions, type Condition, type ListingInput } from "./domain.ts";

/** Claude can also say an item looks worse than any rating sellers can choose. */
export type PhotoRating = Condition | "worse-than-fair" | "cannot-tell";
export type SuggestedDetails = Partial<Pick<ListingInput, "title" | "category" | "description">>;
export interface Suggestions {
  photoProblem: "none" | "not-furniture" | "too-unclear";
  details: SuggestedDetails;
  /** Null when condition features are off. */
  condition: { rating: PhotoRating; reasons: string[] } | null;
}
export interface SuggestionFeatures { details: boolean; condition: boolean }
export const featuresOff: SuggestionFeatures = { details: false, condition: false };
/** How long publishing waits for the photo check. The photo test reports how many replies took longer. */
export const CHECK_WAIT_MS = 15_000;
export const SUGGESTIONS_UNAVAILABLE = "AI suggestions aren't available right now. You can still fill in the form yourself.";

/** Compares the seller's rating with Claude's. Claude never sees the seller's rating. */
export function compareRating(seller: Condition, claude: PhotoRating): "matches" | "worse-than-stated" | "cannot-tell" {
  if (claude === "cannot-tell") return "cannot-tell";
  if (claude === "worse-than-fair") return "worse-than-stated";
  return conditions.indexOf(claude) > conditions.indexOf(seller) ? "worse-than-stated" : "matches";
}

/** Only fills empty text, and the category if the seller hasn't chosen one. */
export function fillEmpty<T extends Pick<ListingInput, "title" | "category" | "description">>(draft: T, details: SuggestedDetails, categoryChosen: boolean): T {
  return {
    ...draft,
    ...(details.title && !draft.title.trim() ? { title: details.title } : {}),
    ...(details.description && !draft.description.trim() ? { description: details.description } : {}),
    ...(details.category && !categoryChosen ? { category: details.category } : {}),
  };
}
