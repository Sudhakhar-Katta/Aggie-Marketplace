import assert from "node:assert/strict";
import test from "node:test";
import {
  ONBOARDING_VERSION,
  STEP_COUNT,
  recordStep,
  onboardingSteps,
  stepNumber,
  defaultOnboarding,
  firstUnfinishedStep,
  isOnboardingComplete,
  normalizeOnboarding,
  onboardingToFilters,
  validateOnboarding,
  type Onboarding,
} from "../src/lib/onboarding.ts";

const complete = (): Onboarding => ({ ...defaultOnboarding, intent: "buy", guidelinesAcceptedAt: 10, completedAt: 20, updatedAt: 20 });

test("a default profile with required fields passes validation", () => {
  assert.equal(validateOnboarding({ ...defaultOnboarding }), true);
  assert.equal(validateOnboarding(complete()), true);
  assert.equal(defaultOnboarding.onboardingVersion, ONBOARDING_VERSION);
});

test("every intent enum is accepted and nothing else", () => {
  for (const intent of ["buy", "sell", "both"]) assert.equal(validateOnboarding({ ...defaultOnboarding, intent }), true);
  for (const intent of ["rent", "", null, undefined, 1]) assert.equal(validateOnboarding({ ...defaultOnboarding, intent }), false);
});

test("optional moveTiming only accepts the known enum", () => {
  for (const moveTiming of ["this-quarter", "next-quarter", "browsing"]) assert.equal(validateOnboarding({ ...defaultOnboarding, moveTiming }), true);
  assert.equal(validateOnboarding({ ...defaultOnboarding, moveTiming: "someday" }), false);
  // Absent optional key is fine.
  const { moveTiming, ...withoutTiming } = { ...defaultOnboarding, moveTiming: "browsing" as const };
  assert.equal(validateOnboarding(withoutTiming), true);
});

test("categories must be real and capped at five", () => {
  assert.equal(validateOnboarding({ ...defaultOnboarding, categories: ["Seating", "Beds", "Storage", "Lighting", "Desks & tables"] }), true);
  assert.equal(validateOnboarding({ ...defaultOnboarding, categories: ["Seating", "Seating"] }), true);
  assert.equal(validateOnboarding({ ...defaultOnboarding, categories: ["All furniture"] }), false);
  assert.equal(validateOnboarding({ ...defaultOnboarding, categories: ["Beds", "Storage", "Lighting", "Seating", "Desks & tables", "Beds"] }), false);
  assert.equal(validateOnboarding({ ...defaultOnboarding, categories: "Seating" }), false);
});

test("maxPrice, area and condition only accept allowed values", () => {
  for (const maxPrice of [null, 0, 25, 50, 100]) assert.equal(validateOnboarding({ ...defaultOnboarding, maxPrice }), true);
  for (const maxPrice of [10, 75, -1, 101]) assert.equal(validateOnboarding({ ...defaultOnboarding, maxPrice }), false);
  for (const area of ["", "Central Davis", "On campus"]) assert.equal(validateOnboarding({ ...defaultOnboarding, area }), true);
  assert.equal(validateOnboarding({ ...defaultOnboarding, area: "Downtown" }), false);
  for (const minCondition of ["", "Like new", "Good", "Fair"]) assert.equal(validateOnboarding({ ...defaultOnboarding, minCondition }), true);
  assert.equal(validateOnboarding({ ...defaultOnboarding, minCondition: "Broken" }), false);
});

test("completedAt is nullable but typed, and unknown keys are rejected", () => {
  assert.equal(validateOnboarding({ ...defaultOnboarding, completedAt: null }), true);
  assert.equal(validateOnboarding({ ...defaultOnboarding, completedAt: 123 }), true);
  assert.equal(validateOnboarding({ ...defaultOnboarding, completedAt: "123" }), false);
  assert.equal(validateOnboarding({ ...defaultOnboarding, surprise: true }), false);
  assert.equal(validateOnboarding({ ...defaultOnboarding, skippedSteps: ["a", "b", "c", "d", "e", "f", "g"] }), false);
  assert.equal(validateOnboarding({ ...defaultOnboarding, onboardingVersion: 2 }), false);
});

test("normalizeOnboarding fills defaults and drops invalid values", () => {
  const normalized = normalizeOnboarding({ intent: "sell", maxPrice: 999, area: "Mars", categories: ["Seating", "All furniture"], extra: "x" });
  assert.equal(validateOnboarding(normalized), true);
  assert.equal(normalized.intent, "sell");
  assert.equal(normalized.maxPrice, null);
  assert.equal(normalized.area, "");
  assert.deepEqual(normalized.categories, ["Seating"]);
  assert.equal("extra" in normalized, false);
  // An empty/garbage input still yields a valid profile.
  assert.equal(validateOnboarding(normalizeOnboarding(null)), true);
  assert.equal(validateOnboarding(normalizeOnboarding("broken")), true);
});

test("onboardingToFilters surfaces budget, area and condition only", () => {
  const filters = onboardingToFilters({ ...defaultOnboarding, maxPrice: 50, area: "North Davis", minCondition: "Good", categories: ["Beds"] });
  assert.deepEqual(filters, { maxPrice: 50, area: "North Davis", condition: "Good" });
  assert.deepEqual(onboardingToFilters(null), { maxPrice: null, area: "", condition: "" });
});

test("onboarding is five steps in order, with no inbox/verification step", () => {
  assert.deepEqual([...onboardingSteps], ["welcome", "account", "intent", "setup", "guidelines"]);
  assert.equal(STEP_COUNT, 5);
  assert.deepEqual(onboardingSteps.map(stepNumber), [1, 2, 3, 4, 5]);
  assert.equal((onboardingSteps as readonly string[]).includes("verify"), false);
});

test("firstUnfinishedStep resumes at the earliest unfinished step", () => {
  const member = { signedIn: true, member: true };
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding }, { signedIn: false, member: false }), 1);
  // Signed in without the UC Davis Google mark: back to the account step, never an inbox step.
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding }, { signedIn: true, member: false }), 2);
  // Signed in with UC Davis Google but no first name yet: the name box in step 2, even with later steps done.
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding }, { ...member, named: false }), 2);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding, skippedSteps: ["intent"] }, { ...member, named: false }), 2);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding, skippedSteps: ["intent"] }, { ...member, named: true }), 4);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding }, member), 3);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding, intent: "sell" }, member), 3);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding, skippedSteps: ["intent"] }, member), 4);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding, maxPrice: 25 }, member), 5);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding, categories: ["Beds"] }, member), 5);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding, skippedSteps: ["intent", "setup"] }, member), 5);
  assert.equal(firstUnfinishedStep({ ...defaultOnboarding, guidelinesAcceptedAt: 9 }, member), 5);
  assert.equal(firstUnfinishedStep(complete(), member), 5);
  for (let i = 0; i < 20; i++) assert.ok(firstUnfinishedStep({ ...defaultOnboarding, skippedSteps: ["setup"] }, member) <= STEP_COUNT);
});

test("answering a step with Continue moves the resume point past it, and the doc still validates", () => {
  const member = { signedIn: true, member: true };
  const intentAnswered = { ...defaultOnboarding, skippedSteps: recordStep([], "intent", "answered") };
  assert.equal(firstUnfinishedStep(intentAnswered, member), 4);
  // Continue on setup with every choice left on "Any" still counts.
  const setupAnswered = { ...intentAnswered, skippedSteps: recordStep(intentAnswered.skippedSteps, "setup", "answered") };
  assert.equal(firstUnfinishedStep(setupAnswered, member), 5);
  assert.equal(validateOnboarding(setupAnswered), true);
  // Skipping after answering (or the reverse) swaps the marker; ids stay unique, known and within the limit of 6.
  assert.deepEqual(recordStep(["intent:answered"], "intent", "skipped"), ["intent"]);
  assert.deepEqual(recordStep(["intent", "intent"], "intent", "answered"), ["intent:answered"]);
  const messy = recordStep(["a", "b", "c", "d", "e", "f"], "setup", "answered");
  assert.deepEqual(messy, ["setup:answered"]);
  let all: string[] = [];
  for (const id of ["intent", "setup"] as const) for (const how of ["skipped", "answered", "skipped"] as const) all = recordStep(all, id, how);
  assert.ok(all.length <= 6 && validateOnboarding({ ...defaultOnboarding, skippedSteps: all }));
});

test("validateOnboarding rejects bad types and shapes", () => {
  for (const bad of [null, undefined, "x", 1, [], { ...defaultOnboarding, guidelinesAcceptedAt: "now" }, { ...defaultOnboarding, checklistDismissed: "yes" }, { ...defaultOnboarding, skippedSteps: "intent" }, { ...defaultOnboarding, skippedSteps: [1] }, { ...defaultOnboarding, updatedAt: null }, { ...defaultOnboarding, categories: [1] }]) {
    assert.equal(validateOnboarding(bad), false, JSON.stringify(bad));
  }
});

test("isOnboardingComplete tracks completedAt", () => {
  assert.equal(isOnboardingComplete(null), false);
  assert.equal(isOnboardingComplete({ ...defaultOnboarding }), false);
  assert.equal(isOnboardingComplete(complete()), true);
});
