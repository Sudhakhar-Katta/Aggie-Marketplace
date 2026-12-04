import { priceLabel, type ShoppingFilters } from "./domain.ts";

/** One removable chip in the active-filter row. `clear` is the change that removes it. */
export interface FilterChip { key: "category" | "price" | "condition" | "area"; label: string; clear: Partial<ShoppingFilters> }

/** Quick budget choices on the filter bar. Any other value typed in the Filters sheet shows as "Up to $X". */
export const priceChoices: { label: string; value: number | null }[] = [
  { label: "Any price", value: null },
  { label: "Free", value: 0 },
  { label: "Under $25", value: 25 },
  { label: "Under $50", value: 50 },
  { label: "Under $100", value: 100 },
];

export function priceRangeLabel(minPrice: number | null | undefined, maxPrice: number | null): string {
  const min = minPrice ?? null;
  if (min === null && maxPrice === null) return "";
  if (maxPrice === 0 && !min) return "Free";
  if (min !== null && maxPrice !== null) return `${priceLabel(min)}–${priceLabel(maxPrice)}`;
  if (min !== null) return `From ${priceLabel(min)}`;
  const preset = priceChoices.find(choice => choice.value === maxPrice);
  return preset ? preset.label : `Up to ${priceLabel(maxPrice as number)}`;
}

/** The filters that are narrowing results right now, in the order they appear on the bar. */
export function activeFilterChips(filters: ShoppingFilters): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.category !== "All furniture") chips.push({ key: "category", label: filters.category, clear: { category: "All furniture" } });
  const price = priceRangeLabel(filters.minPrice, filters.maxPrice);
  if (price) chips.push({ key: "price", label: price, clear: { minPrice: null, maxPrice: null } });
  if (filters.condition) chips.push({ key: "condition", label: `${filters.condition} condition`, clear: { condition: "" } });
  if (filters.area) chips.push({ key: "area", label: filters.area, clear: { area: "" } });
  return chips;
}

type SetupFilters = Pick<ShoppingFilters, "maxPrice" | "area" | "condition">;

/** True when the saved setup sets anything at all. */
export function setupHasFilters(setup: SetupFilters): boolean {
  return setup.maxPrice !== null || setup.area !== "" || setup.condition !== "";
}

/** True when the live budget, area and condition are exactly the saved setup's (and the setup sets something). */
export function setupApplied(filters: ShoppingFilters, setup: SetupFilters): boolean {
  return setupHasFilters(setup) && (filters.minPrice ?? null) === null
    && filters.maxPrice === setup.maxPrice && filters.area === setup.area && filters.condition === setup.condition;
}
