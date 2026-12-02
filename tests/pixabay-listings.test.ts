import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { areas, categories, conditions } from "../src/lib/domain.ts";

const listings = JSON.parse(readFileSync(new URL("../src/lib/pixabay-listings.json", import.meta.url), "utf8"));

test("60 Pixabay preview listings, 12 per real category", () => {
  assert.equal(listings.length, 60);
  for (const category of categories.slice(1)) assert.equal(listings.filter((item: { category: string }) => item.category === category).length, 12, category);
});

test("every Pixabay listing is valid and its photo is downloaded", () => {
  const ids = new Set<string>();
  for (const item of listings) {
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`); ids.add(item.id);
    assert.ok((conditions as readonly string[]).includes(item.condition), item.id);
    assert.ok((areas as readonly string[]).includes(item.area), item.id);
    assert.ok(Number.isInteger(item.price) && item.price >= 0, item.id);
    assert.equal(item.status, "available");
    assert.equal(item.imageUrls.length, 1);
    assert.match(item.imageUrls[0], /^\/images\/listings\/pixabay-\d+\.jpg$/);
    assert.ok(existsSync(new URL(`../public${item.imageUrls[0]}`, import.meta.url)), `missing photo for ${item.id}`);
  }
});
