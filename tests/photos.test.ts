import { test } from "node:test";
import assert from "node:assert/strict";
import cleaned from "../src/lib/clean-photos.json" with { type: "json" };
import { cleanedPhoto, leadPhoto, listingPhotos } from "../src/lib/photos.ts";

const map: Record<string, string> = cleaned;
const [source, clean] = Object.entries(map)[0] ?? [];

test("a listing without a cleaned copy leads with the seller's own photo", () => {
  const listing = { imageUrls: ["/uploads/a.jpg", "", "/uploads/b.jpg"] };
  assert.deepEqual(listingPhotos(listing), [{ src: "/uploads/a.jpg", kind: "seller" }, { src: "/uploads/b.jpg", kind: "seller" }]);
  assert.deepEqual(leadPhoto(listing), { src: "/uploads/a.jpg", kind: "seller" });
  assert.equal(leadPhoto({ imageUrls: [] }), undefined);
  assert.equal(cleanedPhoto(undefined), undefined);
});

test("a cleaned copy leads, and every seller photo still follows it", { skip: !source }, () => {
  const photos = listingPhotos({ imageUrls: [source!, "/uploads/extra.jpg"] });
  assert.deepEqual(photos, [{ src: clean, kind: "cleaned" }, { src: source, kind: "seller" }, { src: "/uploads/extra.jpg", kind: "seller" }]);
});

test("only a seller's first photo is replaced by its cleaned copy", { skip: !source }, () => {
  const photos = listingPhotos({ imageUrls: ["/uploads/first.jpg", source!] });
  assert.equal(photos[0].kind, "seller");
  assert.equal(photos.length, 2);
});

test("every cleaned photo is a JPEG under /images/listings/clean/", () => {
  for (const [from, to] of Object.entries(map)) {
    assert.match(from, /^\/images\//);
    assert.match(to, /^\/images\/listings\/clean\/[\w-]+\.jpg$/);
  }
});
