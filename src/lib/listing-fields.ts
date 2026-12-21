import { areas, validateListing, type Condition, type ListingInput } from "./domain.ts";

/** The sell form's fields, in the order they appear, so focus can move to the first one with a problem. */
export const listingFields = ["title", "price", "category", "condition", "area", "dimensions", "description"] as const;
export type ListingField = typeof listingFields[number];
export type ListingFieldErrors = Partial<Record<ListingField, string>>;
export type ListingFieldInput = Omit<ListingInput, "condition" | "conditionSource"> & { condition?: Condition | null };

/** Valid values for every field, so each field can be checked on its own with `validateListing`'s own messages. */
const valid: ListingInput = { title: "Valid title", description: "x".repeat(20), price: 0, category: "Seating", condition: "Good", area: areas[0], dimensions: "1 in" };

/** One message per field that `validateListing` would reject, worded exactly as it words them. */
export function listingFieldErrors(input: ListingFieldInput): ListingFieldErrors {
  const errors: ListingFieldErrors = {};
  for (const field of listingFields) {
    if (field === "condition" && !input.condition) { errors.condition = "Choose the item's condition."; continue; }
    const value = field === "condition" ? input.condition : input[field];
    const message = validateListing({ ...valid, [field]: value } as ListingInput);
    if (message) errors[field] = message;
  }
  return errors;
}

/** "12 / 20 characters minimum" style counter text for the description. */
export function descriptionCount(text: string, min = 20, max = 2000): string {
  const length = text.trim().length;
  return length < min ? `${length} of ${min} characters minimum` : `${length.toLocaleString("en-US")} / ${max.toLocaleString("en-US")} characters`;
}
