import { test } from "node:test";
import assert from "node:assert/strict";
import { validateListing, type ListingInput } from "../src/lib/domain.ts";
import { descriptionCount, listingFieldErrors, listingFields } from "../src/lib/listing-fields.ts";

const good: ListingInput = { title: "Solid wood desk", description: "Sturdy desk with two drawers and light scratches.", price: 40, category: "Desks & tables", condition: "Good", area: "Central Davis", dimensions: "40 x 20 x 30 in" };

test("a valid listing has no field errors", () => {
  assert.deepEqual(listingFieldErrors(good), {});
});

test("an empty price is an error, but 0 (free) is fine", () => {
  assert.ok(listingFieldErrors({ ...good, price: NaN }).price);
  assert.equal(listingFieldErrors({ ...good, price: 0 }).price, undefined);
});

test("each field gets validateListing's own message", () => {
  const errors = listingFieldErrors({ title: "Hi", description: "short", price: 20000, category: "Seating", condition: null, area: "Central Davis", dimensions: " " });
  assert.deepEqual(Object.keys(errors), ["title", "price", "condition", "dimensions", "description"]);
  assert.equal(errors.title, validateListing({ ...good, title: "Hi" }));
  assert.equal(errors.description, validateListing({ ...good, description: "short" }));
  assert.equal(errors.condition, "Choose the item's condition.");
  assert.deepEqual(listingFields.filter(field => errors[field])[0], "title");
});

test("the description counter shows the minimum until it's met", () => {
  assert.equal(descriptionCount(""), "0 of 20 characters minimum");
  assert.equal(descriptionCount("  twelve chars  "), "12 of 20 characters minimum");
  assert.equal(descriptionCount("x".repeat(1500)), "1,500 / 2,000 characters");
});
