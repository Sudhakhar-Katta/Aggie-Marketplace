// Tests how well Claude rates furniture condition from photos. By default, it only checks the items and shows the
// number of calls and estimated cost. Paid calls only happen with --run and ANTHROPIC_API_KEY.
//
//   node scripts/test-condition-ratings.mjs <items.json>
//   node scripts/test-condition-ratings.mjs <items.json> --run --out <results.json>
//   Add --model claude-opus-5-5 to test one model. Otherwise, it tests all three.
//
// items.json: [{ "id": "item-01", "category": "Seating", "rating": "Good", "photos": ["item-01-a.jpg"] }]
// Use the rating that two people agreed on in person, before seeing Claude's: Like new, Good, Fair or worse-than-fair.
// Keep the items file, photos and results outside any git folder. Get the owners' written permission before using their photos.
import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { claudePhoto } from "../src/lib/claude-photo.ts";
import { categories } from "../src/lib/domain.ts";
import { buildClaudeRequest, readClaudeReply } from "../src/lib/listing-suggestions-server.ts";
import { PRICES, cost, estimate, finalSetProblems, itemProblems, score } from "./lib/photo-test.mjs";

function stop(message) { console.error(message); process.exit(1); }
/** True if the file is inside any git folder, including other copies of this project. */
function inGit(path) {
  for (let folder = dirname(path); ; folder = dirname(folder)) {
    if (existsSync(resolve(folder, ".git"))) return true;
    if (folder === dirname(folder)) return false;
  }
}
const money = amount => `$${amount.toFixed(2)}`;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { run: { type: "boolean" }, out: { type: "string" }, model: { type: "string", multiple: true } } });
const models = [...new Set(values.model ?? Object.keys(PRICES))];
const unknown = models.filter(model => !(model in PRICES));
if (unknown.length) stop(`Unknown model: ${unknown.join(", ")}. Choose from: ${Object.keys(PRICES).join(", ")}.`);
if (positionals.length !== 1 || !existsSync(positionals[0])) stop("Add the path to your items file. See the notes at the top of this script.");
const itemsFile = realpathSync(positionals[0]);
if (inGit(itemsFile)) stop("Keep the items file and photos outside any git folder.");
const folder = dirname(itemsFile);
const photoPath = photo => resolve(folder, photo);
const types = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
let items;
try { items = JSON.parse(readFileSync(itemsFile, "utf8")); } catch { stop("The items file isn't valid JSON."); }
const problems = itemProblems(items, categories.slice(1), photo => existsSync(photoPath(photo)) && extname(photo).toLowerCase() in types && !inGit(realpathSync(photoPath(photo))));
if (problems.length) stop(`Fix these problems first. Photos must be JPG, PNG or WebP files outside any git folder.\n- ${problems.join("\n- ")}`);

const tally = key => Object.entries(Object.groupBy(items, item => item[key])).map(([name, list]) => `${name} ${list.length}`).join(", ");
console.log(`${items.length} items. Ratings: ${tally("rating")}. Categories: ${tally("category")}.`);
const practiceOnly = finalSetProblems(items, categories.slice(1));
if (practiceOnly.length) console.log(`Use this set only for practice. It can't pass the final test:\n- ${practiceOnly.join("\n- ")}`);
for (const model of models) { const { calls, about, most } = estimate(items, model); console.log(`${model}: ${calls} calls, about ${money(about)} (at most about ${money(most)}).`); }
if (!values.run) { console.log("Nothing was sent. To make these paid calls, add --run and --out <results.json>."); process.exit(0); }

if (!values.out) stop("Add --out with a path outside any git folder for the results.");
const out = resolve(values.out);
if (!existsSync(dirname(out))) stop("The folder for --out doesn't exist.");
if (inGit(resolve(realpathSync(dirname(out)), "results"))) stop("Save the results outside any git folder.");
if (existsSync(out)) stop("The --out file already exists. Choose a new name, so earlier results aren't overwritten.");
const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
if (!apiKey) stop("Set ANTHROPIC_API_KEY in this terminal before using --run.");

// Prepare the photos in Chrome with the same code the form uses, before making any paid calls.
const { chromium } = await import("@playwright/test");
const browser = await chromium.launch({ channel: "chrome" });
const prepared = new Map();
try {
  const page = await browser.newPage();
  for (const item of items) {
    prepared.set(item.id, await Promise.all(item.photos.map(photo => page.evaluate(async ([code, data, type]) => {
      const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0));
      return (0, eval)(`(${code})`)(new Blob([bytes], { type }));
    }, [claudePhoto.toString(), readFileSync(photoPath(photo)).toString("base64"), types[extname(photo).toLowerCase()]]))));
  }
} finally { await browser.close(); }

const { default: Anthropic } = await import("@anthropic-ai/sdk");
const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 45_000, logLevel: "off" });
const report = {};
// Create the file before the first paid call. Each save replaces it in one step, so a failed save can't damage earlier results.
writeFileSync(out, "{}", { flag: "wx" });
function saveReport() {
  writeFileSync(`${out}.tmp`, JSON.stringify(report, null, 2));
  renameSync(`${out}.tmp`, out);
}
for (const model of models) {
  const results = [];
  for (const item of items) {
    const start = Date.now();
    const result = { id: item.id, rating: item.rating, category: item.category, claudeRating: null };
    try {
      // Fallbacks are off, so each result comes from the model being tested.
      const message = await client.beta.messages.create(buildClaudeRequest(prepared.get(item.id), model, { fallbacks: false }), { signal: AbortSignal.timeout(45_000) });
      Object.assign(result, { answeredBy: message.model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens });
      const reply = readClaudeReply(message, { details: true, condition: true }, [message.model]);
      if (reply) Object.assign(result, { claudeRating: reply.condition.rating, reasons: reply.condition.reasons, photoProblem: reply.photoProblem, claudeCategory: reply.details.category, title: reply.details.title, description: reply.details.description });
      else result.error = `unusable reply (${message.stop_reason})`;
    } catch (error) { result.error = error?.constructor?.name ?? "error"; }
    results.push({ ...result, seconds: (Date.now() - start) / 1000 });
    // Save after every call, so paid results aren't lost if the script stops.
    report[model] = { ...score(results, categories.slice(1)), cost: results.reduce((sum, row) => sum + cost(model, row.inputTokens ?? 0, row.outputTokens ?? 0), 0), results };
    saveReport();
  }
  const { total, byRating, categoriesCorrect, conditionPassed, categoriesPassed, cost: spent } = report[model];
  const seconds = results.map(row => row.seconds).sort((a, b) => a - b);
  console.log(`\n${model}: ${total.match} match, ${total.tooHigh} too high, ${total.tooLow} too low, ${total.cannotTell} can't tell, ${total.failed} failed.`);
  console.table(byRating);
  console.log(`Answered by: ${[...new Set(results.map(row => row.answeredBy ?? "no answer"))].join(", ")}. Typical time: ${seconds[Math.floor(seconds.length / 2)].toFixed(1)}s, longest ${seconds.at(-1).toFixed(1)}s. Cost: ${money(spent)}, not counting failed calls without token counts.`);
  console.log(`Condition: ${conditionPassed ? "PASS" : "no pass"}. Categories: ${categoriesCorrect} correct (${categoriesPassed ? "PASS" : "no pass"}). A person still needs to check every title and description.`);
}
console.log(`\nResults saved to ${out}`);
