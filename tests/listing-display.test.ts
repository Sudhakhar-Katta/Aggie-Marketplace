import test from "node:test";
import assert from "node:assert/strict";
import { displayDescription, displayTitle, isDemoListing, listedAgo } from "../src/lib/listing-display.ts";

const base = { title: "Oak desk", description: "Solid oak, a few scratches.", ownerId: "student-1" };

test("demo prefix is removed from the displayed title in every dash style", () => {
  for (const title of ["Demo — not for sale: Office chair", "Demo – not for sale: Office chair", "Demo - not for sale: Office chair", "demo—not for sale:office chair", "DEMO — NOT FOR SALE Office chair"]) {
    assert.equal(displayTitle({ title }), "Office chair", title);
  }
});

test("titles without the prefix are unchanged", () => {
  assert.equal(displayTitle({ title: "Papasan chair with cushion" }), "Papasan chair with cushion");
  assert.equal(displayTitle({ title: "Demonstration desk" }), "Demonstration desk");
  assert.equal(displayTitle({ title: "Chair, demo — not for sale: in the middle" }), "Chair, demo — not for sale: in the middle");
});

test("a title that is only the prefix keeps the stored text", () => {
  assert.equal(displayTitle({ title: "Demo — not for sale:" }), "Demo — not for sale:");
});

test("isDemoListing recognises the title prefix, the description sentence and demo owners", () => {
  assert.equal(isDemoListing(base), false);
  assert.equal(isDemoListing({ ...base, title: "Demo — not for sale: Lamp" }), true);
  assert.equal(isDemoListing({ ...base, description: "Demo listing. This item isn't for sale. Bright lamp." }), true);
  assert.equal(isDemoListing({ ...base, description: "Demo listing. This item isn’t for sale." }), true);
  assert.equal(isDemoListing({ ...base, ownerId: "demo-seller-3" }), true);
  assert.equal(isDemoListing({ ...base, ownerId: "demo-sellers-club" }), false);
  assert.equal(isDemoListing({ ...base, title: "Demo desk from a design class" }), false);
});

test("displayDescription drops the demo sentence and keeps the rest", () => {
  assert.equal(displayDescription({ description: "Demo listing. This item isn't for sale. Breathable mesh back." }), "Breathable mesh back.");
  assert.equal(displayDescription({ description: "• Mesh back\nDemo listing. This item isn't for sale.\n• Adjustable seat" }), "• Mesh back\n• Adjustable seat");
  assert.equal(displayDescription({ description: "Solid oak." }), "Solid oak.");
  assert.equal(displayDescription({ description: "Demo listing. This item isn't for sale." }), "Demo listing. This item isn't for sale.");
});

test("listedAgo", () => {
  const now = new Date(2026, 11, 3, 15, 0).getTime();
  assert.equal(listedAgo(new Date(2026, 11, 3, 9, 0).getTime(), now), "Listed today");
  assert.equal(listedAgo(new Date(2026, 11, 2, 22, 0).getTime(), now), "Listed yesterday");
  assert.equal(listedAgo(new Date(2026, 10, 29, 12, 0).getTime(), now), "Listed 4 days ago");
  assert.equal(listedAgo(new Date(2026, 10, 12, 12, 0).getTime(), now), "Listed 3 weeks ago");
  assert.equal(listedAgo(new Date(2026, 7, 1).getTime(), now), "Listed 4 months ago");
  assert.equal(listedAgo(0, now), "");
  assert.equal(listedAgo(now + 3_600_000, now), "");
  assert.equal(listedAgo(Number.NaN, now), "");
});
