// Shared helpers for the trust scripts. Pure: no Firebase, no network.
import { simulate } from "../../src/lib/trust-sim.ts";

export const TRUST_COLLECTIONS = ["trustEvents", "trustScores"];

/** Positive integer from a CLI flag, or the fallback. Throws on junk so a typo never silently runs the default. */
export function intFlag(value, fallback, name) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) throw new Error(`--${name} must be a positive whole number.`);
  return number;
}

/** Load a simulation written by `npm run trust:simulate`, checking it has the expected shape. */
export function parseSimulation(text) {
  const sim = JSON.parse(text);
  if (!sim || sim.meta?.version !== 1 || !Array.isArray(sim.users) || !Array.isArray(sim.events)) throw new Error("Not a trust simulation file (expected meta.version 1, users[], events[]).");
  if (sim.events.some(event => event.demo !== true) || sim.users.some(user => user.demo !== true)) throw new Error("Every simulated user and event must be tagged demo: true.");
  return sim;
}

/** The Firestore document for a score: what moderators need, plus demo/source tags. Ground truth (profile) is never included. */
export function scoreDocument(score, user, source = "simulator") {
  return {
    uid: score.uid, displayName: user?.displayName ?? score.uid, score: score.score, band: score.band, needsReview: score.needsReview,
    behaviors: score.behaviors, primaryCategory: score.primaryCategory, reasons: score.reasons, eventCount: score.eventCount,
    accountAgeDays: score.accountAgeDays, computedAt: score.computedAt, source, demo: source === "simulator",
  };
}

export { simulate };
