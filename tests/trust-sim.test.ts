import { test } from "node:test";
import assert from "node:assert/strict";
import { validateTrustEvent } from "../src/lib/trust.ts";
import { behaviorProfiles, rng, simulate } from "../src/lib/trust-sim.ts";
import { evaluate, formatEvaluation } from "../src/lib/trust-eval.ts";
import { parseSimulation, scoreDocument } from "../scripts/lib/trust-cli.mjs";

test("rng is deterministic per seed", () => {
  const a = rng(7), b = rng(7), c = rng(8);
  const first = [a(), a(), a()];
  assert.deepEqual(first, [b(), b(), b()]);
  assert.notDeepEqual(first, [c(), c(), c()]);
  assert.ok(first.every(value => value >= 0 && value < 1));
});

test("simulate is deterministic and produces the requested population mix", () => {
  const sim = simulate({ seed: 1 });
  assert.deepEqual(simulate({ seed: 1 }), sim);
  assert.notDeepEqual(simulate({ seed: 2 }).events, sim.events);
  assert.equal(sim.users.length, 200);
  const counts = Object.fromEntries(behaviorProfiles.map(profile => [profile, sim.users.filter(user => user.profile === profile).length]));
  assert.deepEqual(counts, { honest: 140, overgrader: 12, "no-show": 12, "fake-payer": 12, "pickup-haggler": 12, aggressive: 12 });
  assert.equal(new Set(sim.users.map(user => user.uid)).size, 200);
  assert.equal(simulate({ seed: 3, users: 37 }).users.length, 37);
});

test("every simulated event is valid, tagged demo, and between two real simulated users", () => {
  const sim = simulate({ seed: 5 });
  const uids = new Set(sim.users.map(user => user.uid));
  assert.ok(sim.events.length > 1000);
  assert.equal(new Set(sim.events.map(event => event.id)).size, sim.events.length);
  for (const event of sim.events) {
    assert.equal(validateTrustEvent(event), null, JSON.stringify(event));
    assert.equal(event.demo, true);
    assert.equal(event.source, "simulator");
    assert.ok(uids.has(event.subjectId) && uids.has(event.actorId));
    assert.ok(event.createdAt <= sim.meta.now);
  }
  for (const user of sim.users) assert.equal(user.demo, true);
  // Every event type shows up.
  assert.deepEqual(new Set(sim.events.map(event => event.type)).size, 7);
});

test("bad actors actually behave badly more often than honest students", () => {
  const sim = simulate({ seed: 6 });
  const profileOf = new Map(sim.users.map(user => [user.uid, user.profile]));
  const rate = (profile: string, type: string) => {
    const people = sim.users.filter(user => user.profile === profile).length;
    return sim.events.filter(event => event.type === type && profileOf.get(event.subjectId) === profile).length / people;
  };
  assert.ok(rate("no-show", "no-show") > 4 * rate("honest", "no-show"));
  assert.ok(rate("fake-payer", "payment-failed") > 10 * rate("honest", "payment-failed"));
  assert.ok(rate("pickup-haggler", "price-change-at-pickup") > 5 * rate("honest", "price-change-at-pickup"));
});

// Quality gate on populations the config was NOT tuned on (tuning used seeds 1-3). Averages over five seeds,
// because one 12-person group can swing a lot. Overgrading is the hardest to catch (honest sellers misjudge too).
test("held-out seeds: the rules catch most bad actors and rarely flag honest students", () => {
  const seeds = [11, 12, 13, 14, 15];
  const results = seeds.map(seed => evaluate(simulate({ seed })));
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const recall = mean(results.map(result => result.overall.recall.value!));
  const precision = mean(results.map(result => result.overall.precision.value!));
  const honest = mean(results.map(result => result.overall.honestFlagRate.value!));
  assert.ok(recall >= 0.6, `recall ${recall}`);
  assert.ok(precision >= 0.85, `precision ${precision}`);
  assert.ok(honest <= 0.05, `honest flag rate ${honest}`);
  for (const [index, row] of results[0].byBehavior.entries()) {
    const behaviorRecall = mean(results.map(result => result.byBehavior[index].recall.value!));
    assert.ok(behaviorRecall >= 0.4, `${row.profile} recall ${behaviorRecall}`);
  }
});

test("evaluate counts precision and recall from ground truth", () => {
  const result = evaluate(simulate({ seed: 1 }));
  const { overall } = result;
  assert.equal(overall.users, 200);
  assert.equal(overall.badActors, 60);
  assert.equal(overall.precision.hits, overall.recall.hits);
  assert.equal(overall.flagged, overall.precision.total);
  assert.equal(result.falsePositives.length, overall.flagged - overall.precision.hits);
  assert.equal(result.misses.length, 60 - overall.recall.hits);
  for (const row of result.byBehavior) {
    assert.equal(row.users, 12);
    assert.ok(row.recall.hits <= row.flagged);
    assert.ok(row.detectableRecall.total <= row.users);
  }
  const text = formatEvaluation(result);
  assert.match(text, /precision/);
  assert.match(text, /pickup-haggler/);
  assert.match(text, /nothing is restricted automatically/);
});

test("simulation fixtures round-trip and score documents never leak the ground-truth profile", () => {
  const sim = simulate({ seed: 2, users: 30 });
  assert.deepEqual(parseSimulation(JSON.stringify(sim)), sim);
  assert.throws(() => parseSimulation(JSON.stringify({ ...sim, events: [{ ...sim.events[0], demo: false }] })), /demo: true/);
  assert.throws(() => parseSimulation("{}"), /Not a trust simulation/);
  const [score] = evaluate(sim).scores;
  const user = sim.users.find(item => item.uid === score.uid);
  const document = scoreDocument(score, user);
  assert.equal(document.demo, true);
  assert.ok(!("profile" in document));
  assert.ok(!JSON.stringify(document).includes(user!.profile === "honest" ? "\"honest\"" : user!.profile));
});
