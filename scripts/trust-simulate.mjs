// Writes a deterministic simulated population + event history to a local JSON fixture. Offline only.
//   npm run trust:simulate                         -> .local/trust/sim-seed-1.json
//   npm run trust:simulate -- --seed 7 --users 500 --out path/to/file.json
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { intFlag, simulate } from "./lib/trust-cli.mjs";

const { values } = parseArgs({ options: { seed: { type: "string" }, users: { type: "string" }, days: { type: "string" }, out: { type: "string" } } });
const seed = intFlag(values.seed, 1, "seed");
const sim = simulate({ seed, users: intFlag(values.users, 200, "users"), days: intFlag(values.days, 120, "days") });
const out = resolve(values.out ?? `.local/trust/sim-seed-${seed}.json`);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(sim, null, 1));
const counts = sim.users.reduce((acc, user) => ({ ...acc, [user.profile]: (acc[user.profile] ?? 0) + 1 }), {});
console.log(`Wrote ${sim.users.length} simulated students and ${sim.events.length} events (${sim.meta.exchanges} exchanges) to ${out}`);
console.log(Object.entries(counts).map(([profile, n]) => `  ${profile}: ${n}`).join("\n"));
