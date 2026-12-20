import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { afterReport, browseListings, canTransition, checkMessage, MESSAGE_BURST, sendFailureMessage, withinMessageBurst, dayLabel, defaultFilters, defaultShoppingFilters, filterListings, filterPriceError, groupByDay, isUnread, matchesShoppingFilters, previewText, quickReplies, shippingRulesPattern, priceLabel, resolveCondition, sortConversations, unreadCount, validateListing, validatePhotos, withConditionSource, type Conversation, type Listing, type ListingInput } from "../src/lib/domain.ts";
import { eligible, initialState, noConstraints, recommend, selectPair } from "../src/lib/preferences.ts";

const input: ListingInput = { title: "Wood study desk", description: "A sturdy wood desk with a small scratch on the top.", price: 19.99, category: "Desks & tables", condition: "Good", area: "Central Davis", dimensions: "40 × 22 × 29 in" };
const fixture = (id: string, values: Partial<Listing>): Listing => ({ ...input, id, ownerId: "seller", ownerName: "Student", imageUrls: ["/photo.jpg"], status: "available", createdAt: 1, hidden: false, reportCount: 0, ...values });

test('invalid shared price ranges cannot return eligible listings', () => {
  for (const prices of [{ maxPrice: -1 }, { maxPrice: Infinity }, { maxPrice: 10001 }, { minPrice: 50, maxPrice: 20 }]) {
    const filters = { ...defaultFilters, ...prices };
    assert.ok(filterPriceError(filters));
    assert.deepEqual(filterListings([fixture('desk', { price: 10 })], filters), []);
  }
  assert.equal(filterPriceError({ minPrice: 0, maxPrice: 0 }), null);
});
test("listing validation handles free furniture, cents, malformed prices and private pickup areas", () => {
  assert.equal(validateListing(input), null);
  assert.equal(validateListing({ ...input, price: 0 }), null);
  assert.equal(validateListing({ ...input, price: 0.29 }), null);
  for (const price of [-1, NaN, Infinity, 10001, 1.234]) assert.ok(validateListing({ ...input, price }));
  assert.ok(validateListing({ ...input, area: "123 private address" }));
  assert.ok(validateListing({ ...input, dimensions: "" }));
});
test("search and filters combine, preserve free prices, and exclude unavailable listings", () => {
  const listings = [fixture("free", { price: 0 }), fixture("cheap", { price: 20 }), fixture("expensive", { price: 80 }), fixture("sold", { price: 5, status: "sold" }), fixture("reported", { price: 1, hidden: true, reportCount: 3 })];
  assert.deepEqual(filterListings(listings, { ...defaultFilters, maxPrice: 0 }).map(item => item.id), ["free"]);
  assert.deepEqual(filterListings(listings, { ...defaultFilters, search: "WOOD desk", maxPrice: 25 }).map(item => item.id), ["free", "cheap"]);
  assert.deepEqual(filterListings(listings, { ...defaultFilters, category: "Seating" }), []);
  assert.deepEqual(filterListings(listings, { ...defaultFilters, sort: "price-desc" }).map(item => item.id), ["expensive", "cheap", "free"]);
});
// Browse: sold listings show only when they have an example chat (demoExchanges).
const soldExamples = new Set(["demo-sold", "demo-reserved", "demo-hidden", "demo-blocked"]);
const browseFixtures = [fixture("open", { price: 10 }), fixture("demo-sold", { price: 20, status: "sold" }), fixture("sold", { price: 30, status: "sold" }),
  fixture("demo-reserved", { price: 40, status: "reserved" }), fixture("demo-hidden", { price: 50, status: "sold", hidden: true, reportCount: 3 }),
  fixture("demo-blocked", { price: 60, status: "sold", ownerId: "blocked-seller" })];
const browse = (filters = defaultFilters, options: { saved?: string[]; savedOnly?: boolean } = {}) =>
  browseListings(browseFixtures, filters, { saved: [], blocked: ["blocked-seller"], soldExamples, ...options }).map(item => item.id);
test("Browse shows sold listings with an example chat, and no other sold, reserved, hidden or blocked ones", () => {
  assert.deepEqual(browse(), ["open", "demo-sold"]);
  assert.deepEqual(browseListings(browseFixtures, defaultFilters, { saved: [], blocked: [], soldExamples: new Set() }).map(item => item.id), ["open"]);
});
test("every Browse filter still applies to sold example listings", () => {
  for (const filters of [{ category: "Seating" }, { maxPrice: 15 }, { minPrice: 25 }, { minPrice: 50, maxPrice: 20 }, { condition: "Like new" }, { area: "North Davis" }, { search: "sofa" }])
    assert.ok(!browse({ ...defaultFilters, ...filters }).includes("demo-sold"), JSON.stringify(filters));
  for (const filters of [{ category: "Desks & tables" }, { minPrice: 15, maxPrice: 25 }, { condition: "Good" }, { area: "Central Davis" }, { search: "wood DESK" }])
    assert.ok(browse({ ...defaultFilters, ...filters }).includes("demo-sold"), JSON.stringify(filters));
  assert.deepEqual(browse({ ...defaultFilters, sort: "price-desc" }), ["demo-sold", "open"]);
});
test("/saved keeps a saved sold example listing, but no other saved sold listing", () => {
  assert.deepEqual(browse(defaultFilters, { saved: ["demo-sold", "sold", "demo-hidden", "demo-blocked"], savedOnly: true }), ["demo-sold"]);
  assert.deepEqual(browse(defaultFilters, { saved: [], savedOnly: true }), []);
});
test("without the example IDs (Discover, Compare, picks), sold listings never match", () => {
  const demoSold = browseFixtures[1];
  assert.equal(matchesShoppingFilters(demoSold, defaultShoppingFilters), false);
  assert.deepEqual(filterListings(browseFixtures, defaultFilters, ["demo-sold"]).map(item => item.id), ["open"]);
  assert.equal(eligible(demoSold, "buyer", noConstraints), false);
  assert.deepEqual(recommend(browseFixtures, "buyer", noConstraints, initialState()).map(item => item.id), ["open"]);
  assert.equal(selectPair([demoSold, fixture("other", { price: 5 })].filter(item => eligible(item, "buyer", noConstraints)), initialState(), new Set(), 0), null);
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
  assert.equal(canTransition("accepted", "completed", "buyer"), false);
  assert.equal(canTransition("accepted", "completed", "seller"), false);
  assert.equal(canTransition("completed", "pending", "buyer"), false);
});
test("prices distinguish Free and retain cents", () => {
  assert.equal(priceLabel(0), "Free"); assert.equal(priceLabel(25), "$25"); assert.equal(priceLabel(19.99), "$19.99");
});
test("chat blocks shipping and delivery requests without flagging ordinary pickup talk", () => {
  for (const text of ["Can you ship it to my dorm?", "Please DELIVER it", "mail it to me", "I can pay for FedEx", "send it to Sacramento", "Could you deliver\nit?"]) assert.ok(checkMessage(text), text);
  for (const text of ["Can you shiping it?", "could you d.e.l.i.v.e.r it", "s-h-i-p it please", "can u delivr", "delievery please", "d e l i v e r please",
    "Can you drop it off at my place?", "drop off at my dorm?", "Could you bring it over to my apartment?", "bring it to my room", "doordash it"]) assert.ok(checkMessage(text), text);
  for (const text of ["I can bring it down to the lobby", "I will bring it to the MU", "friendship", "the deli is near", "Text me at 530-555-0123", "My Venmo is @bea-aggie"]) assert.equal(checkMessage(text), null, text);
  for (const text of ["Is this still available? I can pick it up at the MU.", "Our relationship with this desk is over", "Great for pick-ups", "Ups and downs of moving", "It was delivered new last year", "The box it shipped in is gone"]) assert.equal(checkMessage(text), null, text);
  assert.ok(checkMessage("   ")); assert.ok(checkMessage("x".repeat(2001)));
});
test("the Firestore rules enforce the same shipping pattern as the client", () => {
  const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
  assert.ok(rules.includes(`.matches('${shippingRulesPattern.replace(/\\/g, "\\\\")}')`));
});
test("the third report hides a listing, and reports never un-hide it", () => {
  assert.deepEqual(afterReport({ hidden: false, reportCount: 0 }), { hidden: false, reportCount: 1 });
  assert.deepEqual(afterReport({ hidden: false, reportCount: 2 }), { hidden: true, reportCount: 3 });
  assert.deepEqual(afterReport({ hidden: true, reportCount: 0 }), { hidden: true, reportCount: 1 });
});

const chat = (id: string, values: Partial<Conversation> = {}): Conversation => ({ id, listingId: id, listingTitle: "Desk", buyerId: "buyer", sellerId: "seller", participantIds: ["buyer", "seller"], buyerName: "Buyer", sellerName: "Seller", createdAt: 1, requestStatus: "none", ...values });
test("a chat is unread only when the other student wrote after you last opened it", () => {
  const fromSeller = chat("a", { lastMessageAt: 100, lastSenderId: "seller", lastMessageText: "Still available!" });
  assert.equal(isUnread(fromSeller, "buyer"), true);
  assert.equal(isUnread(fromSeller, "seller"), false);                       // your own message is never unread
  assert.equal(isUnread({ ...fromSeller, buyerReadAt: 100 }, "buyer"), false);
  assert.equal(isUnread({ ...fromSeller, buyerReadAt: 50 }, "buyer"), true);
  assert.equal(isUnread({ ...fromSeller, sellerReadAt: 500 }, "buyer"), true); // the other side's read time doesn't count
  assert.equal(isUnread(chat("empty"), "buyer"), false);                    // older chats without previews
  assert.equal(unreadCount([fromSeller, chat("b"), { ...fromSeller, id: "c", participantIds: ["x", "seller"] }], "buyer"), 1);
});
test("the inbox shows the newest activity first with a short preview", () => {
  const sorted = sortConversations([chat("old", { createdAt: 5 }), chat("active", { createdAt: 1, lastMessageAt: 9 }), chat("new", { createdAt: 7 })]);
  assert.deepEqual(sorted.map(item => item.id), ["active", "new", "old"]);
  assert.equal(previewText(chat("x"), "buyer"), "No messages yet");
  assert.equal(previewText(chat("x", { lastMessageText: "Hi  there\nfriend", lastSenderId: "buyer" }), "buyer"), "You: Hi there friend");
  const long = previewText(chat("x", { lastMessageText: "a".repeat(200), lastSenderId: "seller" }), "buyer");
  assert.equal(long.length, 80); assert.ok(long.endsWith("…"));
});
test("messages are grouped under Today, Yesterday and dated dividers", () => {
  const now = new Date(2026, 10, 17, 15).getTime();
  assert.equal(dayLabel(new Date(2026, 10, 17, 0, 5).getTime(), now), "Today");
  assert.equal(dayLabel(new Date(2026, 10, 16, 23).getTime(), now), "Yesterday");
  assert.equal(dayLabel(new Date(2026, 10, 10).getTime(), now), "Tue, Nov 10");
  assert.match(dayLabel(new Date(2025, 10, 10).getTime(), now), /2025/);
  const groups = groupByDay([{ createdAt: new Date(2026, 10, 16, 9).getTime() }, { createdAt: new Date(2026, 10, 16, 10).getTime() }, { createdAt: now }], now);
  assert.deepEqual(groups.map(group => [group.label, group.items.length]), [["Yesterday", 2], ["Today", 1]]);
});
test("quick replies are allowed messages", () => {
  for (const reply of [...quickReplies.buyer, ...quickReplies.seller]) assert.equal(checkMessage(reply), null, reply);
});
test("the AI condition flag is only saved when the seller chooses the AI estimate", () => {
  assert.equal(resolveCondition(""), null);
  assert.deepEqual(resolveCondition("Good"), { condition: "Good" });
  // The seller's own rating wins, even when it matches the estimate.
  assert.deepEqual(resolveCondition("Good", "Good"), { condition: "Good" });
  assert.equal(resolveCondition("ai-estimate"), null);
  assert.deepEqual(resolveCondition("ai-estimate", "Fair"), { condition: "Fair", conditionSource: "ai-estimate" });
});
test("saving removes an old AI flag without leaving undefined behind", () => {
  const saved = { ...input, id: "desk", ownerId: "seller", ownerName: "Seller", imageUrls: ["/desk.png"], status: "available", createdAt: 1, hidden: false, reportCount: 0, conditionSource: "ai-estimate" } as Listing;
  const unflagged = withConditionSource({ ...saved, ...input }, input);
  assert.equal("conditionSource" in unflagged, false);
  assert.equal("conditionSource" in withConditionSource(saved, { ...input, conditionSource: undefined }), false);
  assert.equal(withConditionSource(unflagged, { ...input, conditionSource: "ai-estimate" }).conditionSource, "ai-estimate");
  assert.equal(saved.conditionSource, "ai-estimate");
});
test("photo checks allow up to four JPG, PNG or WebP files of 5 MB each", () => {
  const photo = { type: "image/jpeg", size: 5 * 1024 * 1024 };
  assert.equal(validatePhotos([photo, { ...photo, type: "image/png" }, { ...photo, type: "image/webp" }, photo], false), null);
  assert.equal(validatePhotos([], true), null);
  assert.match(validatePhotos([], false)!, /at least one photo/);
  for (const bad of [[photo, photo, photo, photo, photo], [{ ...photo, type: "image/gif" }], [{ ...photo, size: photo.size + 1 }]]) assert.match(validatePhotos(bad, true)!, /up to four/);
});

test("a refused message gets a plain sentence, never Firebase's own text", () => {
  const raw = Object.assign(new Error("PERMISSION_DENIED: evaluation error at L285:26"), { code: "permission-denied" });
  assert.equal(sendFailureMessage(raw), "This message couldn’t be sent. This chat isn’t accepting new messages.");
  assert.match(sendFailureMessage({ code: "unavailable" }), /Check your connection/);
  for (const error of [raw, { code: "unavailable" }, new Error("boom"), null]) assert.doesNotMatch(sendFailureMessage(error), /PERMISSION|evaluation|L\d+|boom|blocked/i);
});

test("the burst limit allows 10 messages per chat in 30 seconds", () => {
  const now = 1_000_000;
  assert.equal(MESSAGE_BURST.count, 10);
  assert.equal(withinMessageBurst([], now), true);
  const nine = Array.from({ length: 9 }, (_, index) => now - index * 1000);
  assert.equal(withinMessageBurst(nine, now), true);
  assert.equal(withinMessageBurst([...nine, now - 29_999], now), false);
  assert.equal(withinMessageBurst([...nine, now - 30_000], now), true); // The oldest has left the window.
});
