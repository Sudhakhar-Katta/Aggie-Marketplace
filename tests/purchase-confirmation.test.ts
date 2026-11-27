import assert from "node:assert/strict";
import test from "node:test";
import { Timestamp } from "firebase/firestore";
import type { Conversation, Listing, PurchaseAction } from "../src/lib/domain.ts";
import { applyPreviewPurchaseAction as apply, NO_RESPONSE_MS, planPurchaseAction, restorePreviewConversation } from "../src/lib/purchase-confirmation.ts";

const now = Timestamp.fromMillis(1000);
const later = Timestamp.fromMillis(2000);
const conversation: Conversation = { id: "desk_buyer", listingId: "desk", listingTitle: "Study desk", buyerId: "buyer", sellerId: "seller", participantIds: ["buyer", "seller"], buyerName: "Buyer", sellerName: "Seller", createdAt: 1, requestStatus: "accepted" };
const listing: Listing = { id: "desk", ownerId: "seller", ownerName: "Seller", title: "Study desk", description: "A desk for studying at home.", price: 25, category: "Desks & tables", condition: "Good", area: "On campus", dimensions: "40 × 20 × 30 in", imageUrls: ["/images/desk.png"], createdAt: 1, hidden: false, reportCount: 0, status: "reserved", acceptedConversationId: conversation.id };
const confirm: PurchaseAction = { type: "confirm" };
const report: PurchaseAction = { type: "report-failed-meetup", reason: "no-show" };
const resolve = (resolution: "resume" | "cancel"): PurchaseAction => ({ type: "resolve-failed-meetup", resolution });

for (const first of ["buyer", "seller"]) {
  test(`${first} can confirm first; only the second confirmation sells the furniture`, () => {
    const second = first === "buyer" ? "seller" : "buyer";
    const pending = apply(conversation, listing, first, confirm, now);
    assert.equal(pending.conversation.requestStatus, "accepted");
    assert.equal(pending.conversation.completedAt, undefined);
    assert.equal(pending.listing.status, "reserved");
    assert.deepEqual(planPurchaseAction(pending.conversation, pending.listing, first, confirm, later), { conversation: {} });
    const done = apply(pending.conversation, pending.listing, second, confirm, later);
    assert.equal(done.conversation.requestStatus, "completed");
    assert.equal(done.conversation.completedAt, later);
    assert.equal(done.conversation.completedBy, second);
    assert.equal(done.listing.status, "sold");
    assert.deepEqual(apply(done.conversation, done.listing, second, confirm, now), done);
    assert.equal(conversation.buyerConfirmedAt, undefined);
  });
}

test("outsiders and mismatched or unaccepted reservations cannot confirm", () => {
  assert.throws(() => apply(conversation, listing, "outsider", confirm, now));
  assert.throws(() => apply({ ...conversation, participantIds: ["seller"] }, listing, "buyer", confirm, now));
  assert.throws(() => apply(conversation, { ...listing, id: "other" }, "buyer", confirm, now));
  assert.throws(() => apply(conversation, { ...listing, acceptedConversationId: "other_buyer" }, "buyer", confirm, now));
  assert.throws(() => apply({ ...conversation, requestStatus: "pending" }, listing, "buyer", confirm, now));
});

test("failed meetup pauses confirmation until both agree to resume", () => {
  let state = apply(conversation, listing, "buyer", report, now);
  assert.equal(state.conversation.failedMeetup?.reportedBy, "buyer");
  assert.equal(state.conversation.failedMeetup?.reportedAt, now);
  assert.throws(() => apply(state.conversation, state.listing, "seller", confirm, later));
  assert.throws(() => apply(state.conversation, state.listing, "seller", report, later));
  state = apply(state.conversation, state.listing, "buyer", resolve("resume"), later);
  assert.equal(state.conversation.failedMeetup?.resolvedAt, null);
  state = apply(state.conversation, state.listing, "seller", resolve("resume"), later);
  assert.equal(state.conversation.failedMeetup?.resolution, "resume");
  assert.equal(state.conversation.failedMeetup?.resolvedAt, later);
  assert.equal(state.listing.status, "reserved");
  assert.ok(apply(state.conversation, state.listing, "buyer", confirm, later).conversation.buyerConfirmedAt);
});

test("different votes keep the reservation; matching cancellation votes release it", () => {
  let state = apply(conversation, listing, "seller", report, now);
  state = apply(state.conversation, state.listing, "buyer", resolve("resume"), now);
  state = apply(state.conversation, state.listing, "seller", resolve("cancel"), now);
  assert.equal(state.conversation.requestStatus, "accepted");
  assert.equal(state.conversation.failedMeetup?.resolvedAt, null);
  assert.equal(state.listing.status, "reserved");
  state = apply(state.conversation, state.listing, "buyer", resolve("cancel"), later);
  assert.equal(state.conversation.requestStatus, "cancelled");
  assert.equal(state.conversation.cancelledAt, later);
  assert.equal(state.conversation.cancelledBy, "buyer");
  assert.equal(state.listing.status, "available");
  assert.equal(state.listing.acceptedConversationId, undefined);
});

for (const first of ["buyer", "seller"]) {
  test(`a failed meetup after ${first} confirms preserves evidence and cannot release the furniture`, () => {
    let state = apply(conversation, listing, first, confirm, now);
    state = apply(state.conversation, state.listing, "buyer", report, now);
    for (const actor of ["buyer", "seller"]) assert.throws(() => apply(state.conversation, state.listing, actor, resolve("cancel"), later));
    state = apply(state.conversation, state.listing, "buyer", resolve("resume"), later);
    state = apply(state.conversation, state.listing, "seller", resolve("resume"), later);
    assert.equal(state.conversation[first === "buyer" ? "buyerConfirmedAt" : "sellerConfirmedAt"], now);
  });
}

test("JSON preview restoration preserves completion and failed-meetup timestamp behavior", () => {
  let state = apply(conversation, listing, "buyer", report, now);
  state = apply(state.conversation, state.listing, "buyer", resolve("resume"), later);
  state = apply(state.conversation, state.listing, "seller", resolve("resume"), later);
  state = apply(state.conversation, state.listing, "buyer", confirm, now);
  state = apply(state.conversation, state.listing, "seller", confirm, later);
  const restored = restorePreviewConversation(JSON.parse(JSON.stringify(state.conversation)));
  assert.equal(restored.completedAt?.toMillis(), 2000);
  assert.equal(restored.buyerConfirmedAt?.toMillis(), 1000);
  assert.equal(restored.failedMeetup?.reportedAt.toMillis(), 1000);
  assert.equal(restored.failedMeetup?.resolvedAt?.toMillis(), 2000);
  assert.deepEqual(restorePreviewConversation(conversation), conversation);
});

test("a cancel vote releases the reservation alone only after the other student is silent for 3 days", () => {
  const reported = Timestamp.fromMillis(10_000);
  let state = apply(conversation, listing, "seller", report, reported);
  state = apply(state.conversation, state.listing, "seller", resolve("cancel"), Timestamp.fromMillis(20_000));
  assert.equal(state.conversation.requestStatus, "accepted");
  assert.equal(state.listing.status, "reserved");
  const tooSoon = Timestamp.fromMillis(10_000 + NO_RESPONSE_MS - 1);
  assert.deepEqual(apply(state.conversation, state.listing, "seller", resolve("cancel"), tooSoon).conversation, state.conversation);
  const afterWindow = Timestamp.fromMillis(10_000 + NO_RESPONSE_MS);
  const released = apply(state.conversation, state.listing, "seller", resolve("cancel"), afterWindow);
  assert.equal(released.conversation.requestStatus, "cancelled");
  assert.equal(released.conversation.cancelledBy, "seller");
  assert.equal(released.listing.status, "available");
  assert.equal(released.listing.acceptedConversationId, undefined);
});

test("the 3-day release never applies once the other student has answered or anyone has confirmed", () => {
  const reported = Timestamp.fromMillis(10_000), afterWindow = Timestamp.fromMillis(10_000 + NO_RESPONSE_MS);
  let state = apply(conversation, listing, "seller", report, reported);
  state = apply(state.conversation, state.listing, "buyer", resolve("resume"), reported);
  state = apply(state.conversation, state.listing, "seller", resolve("cancel"), afterWindow);
  assert.equal(state.conversation.requestStatus, "accepted");
  let confirmed = apply(conversation, listing, "buyer", confirm, reported);
  confirmed = apply(confirmed.conversation, confirmed.listing, "seller", report, reported);
  assert.throws(() => apply(confirmed.conversation, confirmed.listing, "seller", resolve("cancel"), afterWindow));
});
