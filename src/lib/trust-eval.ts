// Measures the trust score against the simulator's ground truth.
// "Flagged" = band "review" (the person appears on the moderation page). Per behavior type:
//   recall    = bad actors of that type who are flagged AND named for that behavior / all of that type
//   precision = of everyone flagged and named for that behavior, the share who really are that type
import { scoreAll, trustBehaviors, type TrustBehavior, type TrustConfig, type TrustScore } from "./trust.ts";
import { behaviorProfiles, profileBehavior, type BehaviorProfile, type Simulation } from "./trust-sim.ts";

export interface Rate { hits: number; total: number; value: number | null }
const rate = (hits: number, total: number): Rate => ({ hits, total, value: total ? hits / total : null });

export interface BehaviorResult {
  behavior: TrustBehavior; profile: BehaviorProfile; users: number; flagged: number; recall: Rate; precision: Rate;
  /** Recall among only those who left any evidence of their behavior in the window (no score can catch the rest). */
  detectableRecall: Rate;
}
export interface Evaluation {
  meta: Simulation["meta"];
  overall: { users: number; badActors: number; flagged: number; precision: Rate; recall: Rate; honestFlagRate: Rate; watch: number };
  byBehavior: BehaviorResult[];
  /** How each profile was banded. */
  bands: Record<BehaviorProfile, { ok: number; watch: number; review: number }>;
  /** Honest students who were flagged anyway, for tuning. */
  falsePositives: TrustScore[];
  /** Bad actors who weren't flagged. */
  misses: { score: TrustScore; profile: BehaviorProfile }[];
  scores: TrustScore[];
}

export function evaluate(sim: Simulation, options: { config?: TrustConfig } = {}): Evaluation {
  const scores = scoreAll(sim.users, sim.events, { now: sim.meta.now, config: options.config });
  const profileOf = new Map(sim.users.map(user => [user.uid, user.profile]));
  const flagged = scores.filter(score => score.needsReview);
  const isBad = (uid: string) => profileOf.get(uid) !== "honest";
  const badActors = sim.users.filter(user => user.profile !== "honest").length;
  const honest = sim.users.length - badActors;

  const byBehavior = trustBehaviors.map(behavior => {
    const profile = (Object.keys(profileBehavior) as Exclude<BehaviorProfile, "honest">[]).find(key => profileBehavior[key] === behavior)!;
    const ofType = scores.filter(score => profileOf.get(score.uid) === profile);
    const named = flagged.filter(score => score.behaviors.includes(behavior));
    const caught = (score: TrustScore) => score.needsReview && score.behaviors.includes(behavior);
    const detectable = ofType.filter(score => score.signals.some(signal => signal.behavior === behavior));
    return {
      behavior, profile, users: ofType.length,
      flagged: ofType.filter(score => score.needsReview).length,
      recall: rate(ofType.filter(caught).length, ofType.length),
      detectableRecall: rate(detectable.filter(caught).length, detectable.length),
      precision: rate(named.filter(score => profileOf.get(score.uid) === profile).length, named.length),
    };
  });

  const bands = Object.fromEntries(behaviorProfiles.map(profile => [profile, { ok: 0, watch: 0, review: 0 }])) as Evaluation["bands"];
  for (const score of scores) bands[profileOf.get(score.uid)!][score.band] += 1;

  return {
    meta: sim.meta,
    overall: {
      users: sim.users.length, badActors, flagged: flagged.length,
      precision: rate(flagged.filter(score => isBad(score.uid)).length, flagged.length),
      recall: rate(flagged.filter(score => isBad(score.uid)).length, badActors),
      honestFlagRate: rate(flagged.filter(score => !isBad(score.uid)).length, honest),
      watch: scores.filter(score => score.band === "watch").length,
    },
    byBehavior, bands,
    falsePositives: flagged.filter(score => !isBad(score.uid)),
    misses: scores.filter(score => isBad(score.uid) && !score.needsReview).map(score => ({ score, profile: profileOf.get(score.uid)! })),
    scores,
  };
}

const percent = (r: Rate) => (r.value == null ? "  n/a" : `${(r.value * 100).toFixed(0).padStart(4)}%`);
const pad = (text: string | number, width: number) => String(text).padEnd(width);

/** Plain-text report for the terminal. */
export function formatEvaluation(result: Evaluation): string {
  const { meta, overall } = result;
  const lines = [
    `Trust score evaluation · seed ${meta.seed} · ${meta.users} simulated students · ${meta.exchanges} exchanges over ${meta.days} days`,
    "",
    `Flagged for review: ${overall.flagged}   (watch list: ${overall.watch})`,
    `Overall   precision ${percent(overall.precision)} (${overall.precision.hits}/${overall.precision.total})   recall ${percent(overall.recall)} (${overall.recall.hits}/${overall.recall.total})   honest students flagged ${percent(overall.honestFlagRate)} (${overall.honestFlagRate.hits}/${overall.honestFlagRate.total})`,
    "",
    `${pad("Behavior type", 22)}${pad("Users", 7)}${pad("Flagged", 9)}${pad("Recall", 16)}${pad("Precision", 16)}Recall if detectable`,
    ...result.byBehavior.map(row => `${pad(row.profile, 22)}${pad(row.users, 7)}${pad(row.flagged, 9)}${pad(`${percent(row.recall)} (${row.recall.hits}/${row.recall.total})`, 16)}${pad(`${percent(row.precision)} (${row.precision.hits}/${row.precision.total})`, 16)}${percent(row.detectableRecall)} (${row.detectableRecall.hits}/${row.detectableRecall.total})`),
    "",
    `${pad("Bands by profile", 22)}${pad("ok", 7)}${pad("watch", 9)}review`,
    ...behaviorProfiles.map(profile => `${pad(profile, 22)}${pad(result.bands[profile].ok, 7)}${pad(result.bands[profile].watch, 9)}${result.bands[profile].review}`),
  ];
  if (result.falsePositives.length) {
    lines.push("", "Honest students flagged (false positives):");
    for (const score of result.falsePositives) lines.push(`  ${score.uid}  score ${score.score}  ${score.reasons[0] ?? ""}`);
  }
  if (result.misses.length) {
    lines.push("", "Bad actors not flagged (misses):");
    for (const { score, profile } of result.misses) lines.push(`  ${score.uid}  ${pad(profile, 15)} score ${String(score.score).padStart(3)}  ${score.band}  ${score.eventCount} events`);
  }
  lines.push("", "Recall: share of each type flagged for the right behavior. Precision: of people flagged for a behavior, the share who really are that type.",
    "Recall if detectable: the same, counting only people who left any evidence of that behavior in the simulated window.",
    "Flags only queue a person for a moderator; nothing is restricted automatically.");
  return lines.join("\n");
}
