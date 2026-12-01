import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTrustInput, planTrustEvents, toTrustListing, TrustInputError, type TrustConversation } from "../src/lib/trust-events.ts";

const NOW = 1_800_000_000_000;
const base: TrustConversation = { id: "desk_buyer", listingId: "desk", buyerId: "buyer", sellerId: "seller", participantIds: ["buyer", "seller"], requestStatus: "accepted", failedMeetup: null };
const listing = { price: 400, condition: "Like new" as const };
const plan = (conversation: Partial<TrustConversation>, caller: string, body: unknown) =>
  planTrustEvents({ ...base, ...conversation }, listing, caller, parseTrustInput(body), NOW);

test("sync records both sides of a completed exchange, idempotently", () => {
  const { events, subjects } = plan({ requestStatus: "completed" }, "buyer", { kind: "sync" });
  assert.deepEqual(events.map(e => [e.id, e.type, e.subjectId, e.actorId, e.role]), [
    ["desk_buyer_completed_seller", "exchange-completed", "seller", "buyer", "seller"],
    ["desk_buyer_completed_buyer", "exchange-completed", "buyer", "seller", "buyer"],
  ]);
  assert.deepEqual(subjects, ["seller", "buyer"]);
  assert.deepEqual(plan({ requestStatus: "completed" }, "seller", { kind: "sync" }).events.map(e => e.id), events.map(e => e.id)); // same ids from either side
  assert.ok(events.every(e => e.source === "app" && e.demo === false && e.createdAt === NOW));
  assert.deepEqual(plan({}, "buyer", { kind: "sync" }).events, []); // nothing proven yet
});

test("sync turns a reported no-show into a no-show about the other student", () => {
  const failedMeetup = { reason: "no-show", reportedBy: "buyer", reportedAtMs: 123 };
  const [event] = plan({ failedMeetup }, "seller", { kind: "sync" }).events;
  assert.equal(event.type, "no-show");
  assert.equal(event.subjectId, "seller");
  assert.equal(event.actorId, "buyer");
  assert.equal(event.createdAt, 123);
  assert.equal(event.id, "desk_buyer_noshow_123");
});

test("unresolved payment counts against the buyer only when the seller reports it", () => {
  const seller = plan({ failedMeetup: { reason: "payment-unresolved", reportedBy: "seller", reportedAtMs: 5 } }, "seller", { kind: "sync" }).events;
  assert.deepEqual(seller.map(e => [e.type, e.subjectId]), [["payment-failed", "buyer"]]);
  assert.deepEqual(plan({ failedMeetup: { reason: "payment-unresolved", reportedBy: "buyer", reportedAtMs: 5 } }, "buyer", { kind: "sync" }).events, []);
  assert.deepEqual(plan({ failedMeetup: { reason: "needs-rescheduling", reportedBy: "buyer", reportedAtMs: 5 } }, "buyer", { kind: "sync" }).events, []);
});

test("buyer feedback records safety, condition and the price raised at pickup", () => {
  const { events } = plan({ requestStatus: "completed" }, "buyer", { kind: "feedback", feltSafe: false, receivedCondition: "Fair", demandedPrice: 480 });
  const byType = Object.fromEntries(events.map(e => [e.type, e]));
  assert.equal(byType["safety-feedback"].subjectId, "seller");
  assert.deepEqual([byType["condition-feedback"].type === "condition-feedback" && byType["condition-feedback"].listedCondition], ["Like new"]);
  assert.ok(byType["price-change-at-pickup"].type === "price-change-at-pickup" && byType["price-change-at-pickup"].agreedPrice === 400 && byType["price-change-at-pickup"].demandedPrice === 480);
});

test("feedback rules: only after meeting, condition and price are the buyer's, price must be higher", () => {
  assert.throws(() => plan({}, "buyer", { kind: "feedback", feltSafe: true }), /after it happens/);
  assert.throws(() => plan({ failedMeetup: { reason: "no-show", reportedBy: "buyer", reportedAtMs: 1 } }, "buyer", { kind: "feedback", feltSafe: true }), /after it happens/);
  assert.equal(plan({ failedMeetup: { reason: "item-concern", reportedBy: "buyer", reportedAtMs: 1 } }, "buyer", { kind: "feedback", feltSafe: true }).events.length, 1);
  assert.throws(() => plan({ requestStatus: "completed" }, "seller", { kind: "feedback", feltSafe: true, receivedCondition: "Good" }), /Only the buyer/);
  assert.throws(() => plan({ requestStatus: "completed" }, "buyer", { kind: "feedback", feltSafe: true, demandedPrice: 400 }), /not more than/);
  const seller = plan({ requestStatus: "completed" }, "seller", { kind: "feedback", feltSafe: false }).events[0];
  assert.equal(seller.subjectId, "buyer");
  assert.equal(seller.id, "desk_buyer_safety_seller");
});

test("reports are about the other student, once per reason, and strangers can't file them", () => {
  const [event] = plan({}, "seller", { kind: "report", reason: "aggressive", note: "  Yelled at me  " }).events;
  assert.ok(event.type === "user-report" && event.subjectId === "buyer" && event.note === "Yelled at me" && event.id === "desk_buyer_report_aggressive_seller");
  assert.throws(() => plan({}, "stranger", { kind: "report", reason: "aggressive" }), /Only the buyer and seller/);
  assert.throws(() => parseTrustInput({ kind: "report", reason: "rude" }), TrustInputError);
  assert.throws(() => parseTrustInput({ kind: "report", reason: "aggressive", note: "x".repeat(1001) }), /1,000/);
  assert.throws(() => parseTrustInput({ kind: "feedback" }), /felt safe/);
  assert.throws(() => parseTrustInput({ kind: "feedback", feltSafe: true, receivedCondition: "Broken" }), /condition/);
  assert.throws(() => parseTrustInput({ kind: "ban" }), /Unknown/);
});

test("AI-estimated conditions aren't scored as the seller's rating, but everything else still counts", () => {
  const completed = { ...base, requestStatus: "completed" };
  const on = (source: "ai-estimate" | undefined, caller: string, body: unknown) =>
    planTrustEvents(completed, { ...listing, ...(source ? { conditionSource: source } : {}) }, caller, parseTrustInput(body), NOW).events;
  const feedback = { kind: "feedback", feltSafe: false, receivedCondition: "Poor", demandedPrice: 450 };
  assert.deepEqual(on("ai-estimate", "buyer", feedback).map(e => e.type), ["safety-feedback", "price-change-at-pickup"]);
  assert.deepEqual(on(undefined, "buyer", feedback).map(e => e.type), ["safety-feedback", "condition-feedback", "price-change-at-pickup"]);

  const source = (from: "ai-estimate" | undefined, caller: string, reason: string) => (on(from, caller, { kind: "report", reason })[0] as { conditionSource?: string });
  assert.equal(source("ai-estimate", "buyer", "condition-misrepresented").conditionSource, "ai-estimate");
  // Only saved for "worse condition" reports about the seller, and left out instead of set to undefined.
  for (const event of [source(undefined, "buyer", "condition-misrepresented"), source("ai-estimate", "buyer", "aggressive"), source("ai-estimate", "seller", "condition-misrepresented")]) {
    assert.equal("conditionSource" in event, false);
  }
});

test("the AI flag on a saved listing reaches the planner", () => {
  const saved = { title: "Desk", ownerId: "seller", price: 400, condition: "Like new" };
  assert.deepEqual(toTrustListing(saved), { price: 400, condition: "Like new" });
  for (const conditionSource of [undefined, null, "", "seller", true]) assert.equal("conditionSource" in toTrustListing({ ...saved, conditionSource }), false);
  const flagged = toTrustListing({ ...saved, conditionSource: "ai-estimate" });
  assert.deepEqual(flagged, { price: 400, condition: "Like new", conditionSource: "ai-estimate" });
  const { events } = planTrustEvents({ ...base, requestStatus: "completed" }, flagged, "buyer", parseTrustInput({ kind: "feedback", feltSafe: true, receivedCondition: "Poor" }), NOW);
  assert.deepEqual(events.map(e => e.type), ["safety-feedback"]);
});
