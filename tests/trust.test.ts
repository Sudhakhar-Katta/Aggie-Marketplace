import { test } from "node:test";
import assert from "node:assert/strict";
import { conditionGap, DEFAULT_TRUST_CONFIG, scoreAll, scoreUser, TRUST_EVENT_KEYS, trustBehaviors, validateTrustEvent, type TrustEvent } from "../src/lib/trust.ts";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 1);
const veteran = { uid: "s", createdAt: NOW - 365 * DAY };
let n = 0;
function event(fields: Partial<TrustEvent> & Pick<TrustEvent, "type">, daysAgo = 1): TrustEvent {
  n += 1;
  return { id: `e${n}`, subjectId: "s", actorId: `a${n}`, role: "seller", conversationId: `c${n}`, createdAt: NOW - daysAgo * DAY, source: "app", demo: false, ...fields } as TrustEvent;
}
const score = (events: TrustEvent[], subject = veteran, now = NOW) => scoreUser(subject, events, { now });

test("validateTrustEvent accepts each event type and rejects malformed ones", () => {
  const good: TrustEvent[] = [
    event({ type: "exchange-completed", agreedPrice: 400, finalPrice: 400 }),
    event({ type: "no-show" }),
    event({ type: "price-change-at-pickup", agreedPrice: 400, demandedPrice: 480 }),
    event({ type: "payment-failed", role: "buyer" }),
    event({ type: "condition-feedback", listedCondition: "Like new", receivedCondition: "Fair" }),
    event({ type: "safety-feedback", feltSafe: false }),
    event({ type: "user-report", reason: "aggressive", note: "Yelled at me." }),
  ];
  for (const item of good) assert.equal(validateTrustEvent(item), null, item.type);
  assert.match(validateTrustEvent({ ...good[1], actorId: "s" })!, /themselves/);
  assert.match(validateTrustEvent({ ...good[1], extra: 1 })!, /Unknown field "extra"/);
  assert.match(validateTrustEvent({ ...good[2], demandedPrice: 300 })!, /above agreedPrice/);
  assert.match(validateTrustEvent({ ...good[2], role: "buyer" })!, /seller/);
  assert.match(validateTrustEvent({ ...good[4], receivedCondition: "Broken" })!, /condition/);
  assert.match(validateTrustEvent({ ...good[6], reason: "rude" })!, /reason/);
  assert.match(validateTrustEvent({ ...good[1], source: "simulator", demo: false })!, /demo: true/);
  assert.match(validateTrustEvent({ ...good[1], type: "ban" })!, /Unknown event type/);
  // Every key an event can carry is in the allow-list the rules mirror.
  for (const item of good) for (const key of Object.keys(item)) assert.ok((TRUST_EVENT_KEYS as readonly string[]).includes(key), key);
});

test("conditionGap counts grades worse than listed, never negative", () => {
  assert.equal(conditionGap("Like new", "Like new"), 0);
  assert.equal(conditionGap("Like new", "Good"), 1);
  assert.equal(conditionGap("Good", "Poor"), 2);
  assert.equal(conditionGap("Fair", "Like new"), 0);
});

test("no evidence means a zero score and no review", () => {
  const result = score([event({ type: "exchange-completed", agreedPrice: 50, finalPrice: 50 })]);
  assert.equal(result.score, 0);
  assert.equal(result.band, "ok");
  assert.equal(result.needsReview, false);
  assert.deepEqual(result.behaviors, []);
  assert.deepEqual(result.reasons, []);
});

test("a single one-off incident is a watch at most, a repeated pattern goes to review", () => {
  const once = score([event({ type: "no-show" })]);
  assert.notEqual(once.band, "review");
  const twice = score([event({ type: "no-show" }), event({ type: "no-show" })]);
  assert.equal(twice.band, "review");
  assert.deepEqual(twice.behaviors, ["no-show"]);
  assert.equal(twice.primaryCategory, "hard-scam");
  assert.match(twice.reasons[0], /Didn't show up to 2 meetups/);
});

test("each behavior type is detected and named, with its scam category", () => {
  const cases: [TrustEvent[], string, string][] = [
    [[event({ type: "condition-feedback", listedCondition: "Like new", receivedCondition: "Fair" }), event({ type: "condition-feedback", listedCondition: "Good", receivedCondition: "Fair" })], "overgrading", "soft-scam"],
    [[event({ type: "payment-failed", role: "buyer" }), event({ type: "payment-failed", role: "buyer" })], "fake-payment", "hard-scam"],
    [[event({ type: "price-change-at-pickup", agreedPrice: 400, demandedPrice: 480 }), event({ type: "price-change-at-pickup", agreedPrice: 100, demandedPrice: 150 })], "pickup-price-change", "bad-behavior"],
    [[event({ type: "safety-feedback", feltSafe: false }), event({ type: "safety-feedback", feltSafe: false })], "aggressive", "bad-behavior"],
  ];
  for (const [events, behavior, category] of cases) {
    const result = score(events);
    assert.equal(result.needsReview, true, behavior);
    assert.equal(result.behaviors[0], behavior);
    assert.equal(result.primaryCategory, category);
  }
  assert.match(score(cases[2][0]).reasons[0], /Asked for more than the agreed price at pickup in 2 of 2 sales \(about \$65 more/);
});

test("old incidents decay with the configured half-life", () => {
  const fresh = score([event({ type: "no-show" }, 1), event({ type: "no-show" }, 1)]);
  const old = score([event({ type: "no-show" }, 1 + DEFAULT_TRUST_CONFIG.halfLifeDays), event({ type: "no-show" }, 1 + DEFAULT_TRUST_CONFIG.halfLifeDays)]);
  assert.ok(Math.abs(old.raw - fresh.raw / 2) < 0.2, `${old.raw} vs ${fresh.raw}`);
  assert.ok(old.score < fresh.score);
});

test("new accounts weigh the same evidence more heavily", () => {
  const events = () => [event({ type: "no-show" })];
  const young = score(events(), { uid: "s", createdAt: NOW - 5 * DAY });
  const middle = score(events(), { uid: "s", createdAt: NOW - 20 * DAY });
  const old = score(events());
  assert.equal(young.newAccountFactor, 1.5);
  assert.equal(middle.newAccountFactor, 1.25);
  assert.equal(old.newAccountFactor, 1);
  assert.ok(young.score > middle.score && middle.score > old.score);
  assert.ok(young.reasons.some(reason => /New account \(5 days old\)/.test(reason)));
});

test("clean exchanges earn capped credit", () => {
  const problems = [event({ type: "no-show" })];
  const withHistory = score([...problems, ...Array.from({ length: 4 }, () => event({ type: "exchange-completed", agreedPrice: 20, finalPrice: 20 }))]);
  assert.ok(withHistory.score < score(problems).score);
  const many = Array.from({ length: 40 }, () => event({ type: "exchange-completed", agreedPrice: 20, finalPrice: 20 }));
  const capped = score([...problems, ...problems.map(() => event({ type: "no-show" })), ...many]);
  assert.ok(capped.raw > 0, "a long history can't erase a pattern");
});

test("a report about an observed incident doesn't double count, and one reporter can't stack reports", () => {
  const observed = event({ type: "no-show", conversationId: "c-x", actorId: "buyer" });
  const reported = event({ type: "user-report", reason: "no-show", conversationId: "c-x", actorId: "buyer" });
  assert.equal(score([observed, reported]).raw, score([observed]).raw);
  const spam = Array.from({ length: 10 }, () => event({ type: "user-report", reason: "aggressive", conversationId: undefined, actorId: "angry" }));
  assert.equal(score(spam).signals[0].incidents, 1);
  assert.equal(score(spam).needsReview, false);
  const many = Array.from({ length: 4 }, (_, i) => event({ type: "user-report", reason: "aggressive", conversationId: undefined, actorId: `r${i}` }));
  assert.equal(score(many).signals[0].reporters, 4);
  assert.ok(score(many).score > score(spam).score);
});

test("events about other people, self-made events and future events are ignored", () => {
  const result = score([
    event({ type: "no-show", subjectId: "someone-else" }),
    event({ type: "no-show", actorId: "s" }),
    event({ type: "no-show" }, -3),
  ]);
  assert.equal(result.eventCount, 0);
  assert.equal(result.score, 0);
});

test("the score never takes action: its strongest output is needsReview", () => {
  const result = score(Array.from({ length: 8 }, () => event({ type: "payment-failed", role: "buyer" })));
  assert.equal(result.score <= 100, true);
  assert.equal(result.needsReview, true);
  for (const key of Object.keys(result)) assert.doesNotMatch(key, /^(ban(ned)?|block(ed)?|suspend(ed)?|disabled?|hidden?|restrict(ed)?|actions?|autoBan)$/i);
});

test("scoreAll sorts most suspicious first and covers every behavior label", () => {
  const events = [event({ type: "no-show", subjectId: "b" }), event({ type: "no-show", subjectId: "b" })];
  const all = scoreAll([{ uid: "a", createdAt: veteran.createdAt }, { uid: "b", createdAt: veteran.createdAt }], events, { now: NOW });
  assert.deepEqual(all.map(item => item.uid), ["b", "a"]);
  assert.equal(trustBehaviors.length, 5);
});
