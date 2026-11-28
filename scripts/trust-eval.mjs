// Scores simulated students and reports precision/recall per behavior type against the simulator's ground truth.
// Offline: generates the simulation in memory, or reads a fixture from `npm run trust:simulate`.
//   npm run trust:eval
//   npm run trust:eval -- --seed 4            (a different population)
//   npm run trust:eval -- --in .local/trust/sim-seed-1.json
//   npm run trust:eval -- --json > result.json
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { evaluate, formatEvaluation } from "../src/lib/trust-eval.ts";
import { intFlag, parseSimulation, simulate } from "./lib/trust-cli.mjs";

const { values } = parseArgs({ options: { seed: { type: "string" }, users: { type: "string" }, in: { type: "string" }, json: { type: "boolean" } } });
const sim = values.in ? parseSimulation(await readFile(values.in, "utf8")) : simulate({ seed: intFlag(values.seed, 1, "seed"), users: intFlag(values.users, 200, "users") });
const result = evaluate(sim);
if (values.json) {
  const { scores, falsePositives, misses, ...summary } = result;
  console.log(JSON.stringify({ ...summary, falsePositives: falsePositives.map(score => score.uid), misses: misses.map(miss => ({ uid: miss.score.uid, profile: miss.profile, score: miss.score.score })) }, null, 2));
} else console.log(formatEvaluation(result));
