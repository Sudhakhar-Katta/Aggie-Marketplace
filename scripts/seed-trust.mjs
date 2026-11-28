// Writes simulated trust events + computed trust scores to the LOCAL Firestore emulator, tagged demo: true,
// so the /admin moderation page has people to review while `npm run dev:local` is running.
// Emulator-only (same guard as seed:local): never writes to the real aggie-furniture-plus project.
//
//   PowerShell (second terminal, while `npm run dev:local` runs):
//     $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; npm run seed:trust
//   Options: --yes (skip the prompt) --seed N --users N
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { scoreAll } from "../src/lib/trust.ts";
import { seedProjectId, seedTargetError } from "./lib/env.mjs";
import { intFlag, scoreDocument, simulate } from "./lib/trust-cli.mjs";

const { values } = parseArgs({ options: { yes: { type: "boolean" }, seed: { type: "string" }, users: { type: "string" } } });
const problem = seedTargetError(process.env);
if (problem) { console.error(`seed:trust refused: ${problem}`); process.exit(1); }
const projectId = seedProjectId(process.env);

const now = Date.now();
const sim = simulate({ seed: intFlag(values.seed, 1, "seed"), users: intFlag(values.users, 200, "users"), now });
const scores = scoreAll(sim.users, sim.events, { now });
const flagged = scores.filter(score => score.needsReview).length;

console.log(`Project: ${projectId} (emulator)`);
if (!values.yes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`About to write ${sim.events.length} demo trust events and ${scores.length} demo trust scores (${flagged} flagged for review). Type yes to continue: `);
  rl.close();
  if (answer.trim().toLowerCase() !== "yes") { console.log("Aborted. Nothing was written."); process.exit(1); }
}

const db = getFirestore(initializeApp({ projectId }));
const users = new Map(sim.users.map(user => [user.uid, user]));
const writes = [
  ...sim.events.map(event => [`trustEvents/${event.id}`, event]),
  ...scores.map(score => [`trustScores/${score.uid}`, scoreDocument(score, users.get(score.uid))]),
];
for (let i = 0; i < writes.length; i += 400) {
  const batch = db.batch();
  for (const [path, data] of writes.slice(i, i + 400)) batch.set(db.doc(path), data);
  await batch.commit();
}
console.log(`Wrote ${sim.events.length} trust events and ${scores.length} trust scores (${flagged} need review). Open /admin to see them.`);
console.log("Remove them with: npm run seed:trust:clear");
process.exit(0);
