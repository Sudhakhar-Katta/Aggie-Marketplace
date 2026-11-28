// Deletes every demo: true document from trustEvents and trustScores in the LOCAL Firestore emulator.
// Never touches documents without demo == true, and never runs against a real project.
//   $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; npm run seed:trust:clear   (add -- --yes to skip the prompt)
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { seedProjectId, seedTargetError } from "./lib/env.mjs";
import { TRUST_COLLECTIONS } from "./lib/trust-cli.mjs";

const { values } = parseArgs({ options: { yes: { type: "boolean" } } });
const problem = seedTargetError(process.env);
if (problem) { console.error(`seed:trust:clear refused: ${problem}`); process.exit(1); }
const projectId = seedProjectId(process.env);
const db = getFirestore(initializeApp({ projectId }));

const found = {};
for (const name of TRUST_COLLECTIONS) found[name] = (await db.collection(name).where("demo", "==", true).get()).docs;
const total = Object.values(found).reduce((sum, docs) => sum + docs.length, 0);
console.log(`Project: ${projectId} (emulator)`);
console.log(TRUST_COLLECTIONS.map(name => `  ${name}: ${found[name].length} demo documents`).join("\n"));
if (!total) { console.log("Nothing to delete."); process.exit(0); }
if (!values.yes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`Delete these ${total} demo documents? Type yes to continue: `);
  rl.close();
  if (answer.trim().toLowerCase() !== "yes") { console.log("Aborted. Nothing was deleted."); process.exit(1); }
}
const refs = Object.values(found).flat().map(snapshot => snapshot.ref);
for (let i = 0; i < refs.length; i += 400) {
  const batch = db.batch();
  for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
  await batch.commit();
}
console.log(`Deleted ${total} demo trust documents.`);
process.exit(0);
