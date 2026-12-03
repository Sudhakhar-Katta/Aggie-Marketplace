import test from "node:test";
import assert from "node:assert/strict";
import { defaultShoppingFilters } from "../src/lib/domain.ts";
import { activeFilterChips, priceRangeLabel, setupApplied, setupHasFilters } from "../src/lib/filter-chips.ts";

test("no chips for the default filters", () => {
  assert.deepEqual(activeFilterChips(defaultShoppingFilters), []);
});

test("one chip per active filter, each with the change that removes it", () => {
  const chips = activeFilterChips({ category: "Seating", maxPrice: 50, condition: "Good", area: "Central Davis" });
  assert.deepEqual(chips.map(chip => chip.label), ["Seating", "Under $50", "Good condition", "Central Davis"]);
  assert.deepEqual(chips.map(chip => chip.clear), [{ category: "All furniture" }, { minPrice: null, maxPrice: null }, { condition: "" }, { area: "" }]);
});

test("price labels", () => {
  assert.equal(priceRangeLabel(null, null), "");
  assert.equal(priceRangeLabel(undefined, 0), "Free");
  assert.equal(priceRangeLabel(null, 100), "Under $100");
  assert.equal(priceRangeLabel(null, 70), "Up to $70");
  assert.equal(priceRangeLabel(null, 12.5), "Up to $12.50");
  assert.equal(priceRangeLabel(20, null), "From $20");
  assert.equal(priceRangeLabel(10, 60), "$10–$60");
  assert.equal(priceRangeLabel(0, 0), "Free");
});

test("setupApplied only when budget, area and condition match a setup that sets something", () => {
  const setup = { maxPrice: 100, area: "Central Davis", condition: "" };
  const live = { ...defaultShoppingFilters, ...setup };
  assert.equal(setupHasFilters(setup), true);
  assert.equal(setupApplied(live, setup), true);
  assert.equal(setupApplied({ ...live, category: "Beds" }, setup), true, "category isn't part of the setup filters");
  assert.equal(setupApplied({ ...live, maxPrice: 50 }, setup), false);
  assert.equal(setupApplied({ ...live, minPrice: 10 }, setup), false);
  assert.equal(setupApplied({ ...live, area: "" }, setup), false);
  const empty = { maxPrice: null, area: "", condition: "" };
  assert.equal(setupHasFilters(empty), false);
  assert.equal(setupApplied(defaultShoppingFilters, empty), false);
});
