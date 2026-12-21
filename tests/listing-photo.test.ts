import { test } from "node:test";
import assert from "node:assert/strict";
import { addPhotos, jpegName, makeCover, scaledSize, tooManyPhotosMessage, unreadablePhotoMessage } from "../src/lib/listing-photo.ts";

test("photos are scaled down to 2048px on the long edge, never up", () => {
  assert.deepEqual(scaledSize(4032, 3024), { width: 2048, height: 1536 });
  assert.deepEqual(scaledSize(3024, 4032), { width: 1536, height: 2048 });
  assert.deepEqual(scaledSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(scaledSize(10000, 1), { width: 2048, height: 1 });
});

test("uploaded copies are named .jpg", () => {
  assert.equal(jpegName("IMG_1234.HEIC"), "IMG_1234.jpg");
  assert.equal(jpegName("desk.photo.png"), "desk.photo.jpg");
  assert.equal(jpegName("chair"), "chair.jpg");
  assert.equal(jpegName(".heic"), "photo.jpg");
});

test("new picks add to the set up to four, and name what didn't fit", () => {
  assert.deepEqual(addPhotos(["a", "b"], ["c"]), { kept: ["a", "b", "c"], overflow: [] });
  assert.deepEqual(addPhotos(["a", "b", "c"], ["d", "e", "f"]), { kept: ["a", "b", "c", "d"], overflow: ["e", "f"] });
  assert.deepEqual(addPhotos(["a", "b", "c", "d"], ["e"]), { kept: ["a", "b", "c", "d"], overflow: ["e"] });
  assert.equal(tooManyPhotosMessage(["e.jpg", "f.jpg"]), "You can add up to 4 photos, so e.jpg and f.jpg weren’t added.");
  assert.equal(unreadablePhotoMessage("IMG_1234.HEIC"), "Couldn’t read IMG_1234.HEIC. Try a JPG or PNG.");
});

test("make cover moves a photo to the front and keeps the rest in order", () => {
  assert.deepEqual(makeCover(["a", "b", "c", "d"], 2), ["c", "a", "b", "d"]);
  assert.deepEqual(makeCover(["a", "b"], 0), ["a", "b"]);
  assert.deepEqual(makeCover(["a", "b"], 5), ["a", "b"]);
});
