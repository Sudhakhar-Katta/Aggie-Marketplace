import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { canTransition, defaultFilters, filterListings, isStudent, meetupSpots, priceLabel, validateListing, type Listing, type ListingInput } from "../src/lib/domain.ts";

const input: ListingInput = { title: "Wood study desk", description: "A sturdy wood desk with a small scratch on the top.", price: 19.99, category: "Desks & tables", condition: "Good", area: "Shields Library entrance", dimensions: "40 × 22 × 29 in" };
const fixture = (id: string, values: Partial<Listing>): Listing => ({ ...input, id, ownerId: "seller", ownerName: "Student", imageUrls: ["/photo.jpg"], status: "available", createdAt: 1, ...values });
test("only verified exact university-domain emails count as student accounts", () => {
  assert.equal(isStudent("aggie@ucdavis.edu", true), true);
  assert.equal(isStudent("aggie@UCDAVIS.EDU", true), true);
  for (const email of ["aggie@ucdavis.edu.evil.com", "aggie@gmail.com", "aggie@sub.ucdavis.edu", "@ucdavis.edu", "x y@ucdavis.edu", null]) assert.equal(isStudent(email, true), false);
  assert.equal(isStudent("aggie@ucdavis.edu", false), false);
});
test("listing validation handles free furniture, cents, malformed prices and private pickup areas", () => {
  assert.equal(validateListing(input), null);
  assert.equal(validateListing({ ...input, price: 0 }), null);
  assert.equal(validateListing({ ...input, price: 0.29 }), null);
  for (const price of [-1, NaN, Infinity, 10001, 1.234]) assert.ok(validateListing({ ...input, price }));
  assert.ok(validateListing({ ...input, area: "123 private address" }));
  assert.ok(validateListing({ ...input, area: "North Davis" }));
  assert.ok(validateListing({ ...input, dimensions: "" }));
});
test("search and filters combine, preserve free prices, and exclude unavailable listings", () => {
  const listings = [fixture("free", { price: 0 }), fixture("cheap", { price: 20 }), fixture("expensive", { price: 80 }), fixture("sold", { price: 5, status: "sold" })];
  assert.deepEqual(filterListings(listings, { ...defaultFilters, maxPrice: 0 }).map(item => item.id), ["free"]);
  assert.deepEqual(filterListings(listings, { ...defaultFilters, search: "WOOD desk", maxPrice: 25 }).map(item => item.id), ["free", "cheap"]);
  assert.deepEqual(filterListings(listings, { ...defaultFilters, category: "Seating" }), []);
  assert.deepEqual(filterListings(listings, { ...defaultFilters, sort: "price-desc" }).map(item => item.id), ["expensive", "cheap", "free"]);
});
test("recommendations use saved categories without mutating the source list", () => {
  const listings = [fixture("desk", { price: 10 }), fixture("chair", { price: 40, category: "Seating" })];
  assert.equal(filterListings(listings, defaultFilters, ["chair"])[0].id, "chair");
  assert.equal(listings[0].id, "desk");
});
test("purchase transitions cannot skip seller acceptance or allow buyer self-acceptance", () => {
  assert.equal(canTransition("none", "pending", "buyer"), true);
  assert.equal(canTransition("pending", "accepted", "seller"), true);
  assert.equal(canTransition("pending", "accepted", "buyer"), false);
  assert.equal(canTransition("pending", "completed", "buyer"), false);
  assert.equal(canTransition("accepted", "completed", "buyer"), true);
  assert.equal(canTransition("accepted", "completed", "seller"), false);
  assert.equal(canTransition("completed", "pending", "buyer"), false);
});
test("prices distinguish Free and retain cents", () => {
  assert.equal(priceLabel(0), "Free"); assert.equal(priceLabel(25), "$25"); assert.equal(priceLabel(19.99), "$19.99");
});
test("meetup spots are public campus places and match the Firestore rules", () => {
  const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
  const ruleSpots = /data\.area in \[([^\]]+)\]/.exec(rules)![1].split(",").map(spot => spot.trim().slice(1, -1));
  assert.deepEqual(ruleSpots, [...meetupSpots]);
  for (const spot of meetupSpots) assert.doesNotMatch(spot, /\d/); // no street addresses
});
