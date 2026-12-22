// Tests how well Claude rates furniture condition from photos. By default, it only checks the items and shows the
// number of calls and estimated cost. Paid calls only happen with --run and ANTHROPIC_API_KEY.
//
//   node scripts/test-condition-ratings.mjs <photo folder>
//   node scripts/test-condition-ratings.mjs <photo folder> --run --out <results.json>
//   It tests the model the site uses. To compare others, add --model for each one, such as --model claude-sonnet-5-5.
//
// Sort the photos into folders by rating, category and item: Good/Seating/blue-chair/front.jpg. A folder with one item
// is a cheap first check that the key and account work.
// An items file works too: [{ "id": "item-01", "category": "Seating", "rating": "Good", "photos": ["item-01-a.jpg"] }]
// Use the rating that two people agreed on in person, before seeing Claude's: Like new, Good, Fair or worse-than-fair.
// Keep the items file, photos and results outside any git folder. Get the owners' written permission before using their photos.
import { existsSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { claudePhoto } from "../src/lib/claude-photo.ts";
import { categories } from "../src/lib/domain.ts";
import { PHOTO_MAX_EDGE, PHOTO_QUALITY } from "../src/lib/listing-photo.ts";
import { CHECK_WAIT_MS } from "../src/lib/listing-suggestions.ts";
import { CLAUDE_MODEL, buildClaudeRequest, readClaudeReply } from "../src/lib/listing-suggestions-server.ts";
import { PRICES, cost, estimate, finalSetProblems, itemProblems, itemsFromPaths, score } from "./lib/photo-test.mjs";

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
const models = [...new Set(values.model ?? [CLAUDE_MODEL])];
const unknown = models.filter(model => !(model in PRICES));
if (unknown.length) stop(`Unknown model: ${unknown.join(", ")}. Choose from: ${Object.keys(PRICES).join(", ")}.`);
if (positionals.length !== 1 || !existsSync(positionals[0])) stop("Add the path to your photo folder. See the notes at the top of this script.");
const itemsFile = realpathSync(positionals[0]);
if (inGit(itemsFile)) stop("Keep the photos and items file outside any git folder.");
const isFolder = statSync(itemsFile).isDirectory();
const folder = isFolder ? itemsFile : dirname(itemsFile);
const photoPath = photo => resolve(folder, photo);
const types = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
let items;
const problems = [];
if (isFolder) {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter(entry => !entry.isDirectory());
  const found = itemsFromPaths(files.map(entry => relative(folder, resolve(entry.parentPath, entry.name))), categories.slice(1));
  items = found.items;
  problems.push(...found.problems);
} else try { items = JSON.parse(readFileSync(itemsFile, "utf8")); } catch { stop("The items file isn't valid JSON."); }
problems.push(...itemProblems(items, categories.slice(1), photo => existsSync(photoPath(photo)) && extname(photo).toLowerCase() in types && !inGit(realpathSync(photoPath(photo)))));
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

// Prepare the photos in Chrome the way the form does, before making any paid calls: first the copy that's uploaded
// (listing-photo.ts), then Claude's smaller copy of it.
const { chromium } = await import("@playwright/test");
const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch()); // Playwright's own browser, if Chrome isn't installed.
const prepared = new Map();
try {
  const page = await browser.newPage();
  for (const item of items) {
    prepared.set(item.id, await Promise.all(item.photos.map(photo => page.evaluate(async ([code, data, type, maxEdge, quality]) => {
      const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const ratio = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const context = canvas.getContext("2d");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const uploaded = await new Promise(done => canvas.toBlob(done, "image/jpeg", quality));
      return (0, eval)(`(${code})`)(uploaded);
    }, [claudePhoto.toString(), readFileSync(photoPath(photo)).toString("base64"), types[extname(photo).toLowerCase()], PHOTO_MAX_EDGE, PHOTO_QUALITY]))));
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
    } catch (error) {
      result.error = error?.constructor?.name ?? "error";
      // On the first item, these mean the key, account or model isn't set up, so every other call would fail too.
      if (!results.length && [400, 401, 403, 404].includes(error?.status)) stop(`${model} refused the first call, so the test stopped: ${error.message}\nCheck the key, the account's credit and its data retention setting. claude-opus-5-6 needs 30-day retention.`);
    }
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
  const slow = results.filter(row => row.seconds * 1000 > CHECK_WAIT_MS).length;
  if (slow) console.log(`${slow} took over ${CHECK_WAIT_MS / 1000}s. Publishing doesn't wait that long, so those sellers wouldn't see a warning.`);
  const misses = results.filter(row => row.claudeRating !== row.rating);
  if (misses.length) console.log(`Didn't match:\n${misses.map(row => `- ${row.id}: people said ${row.rating}, Claude said ${row.claudeRating ?? `nothing (${row.error})`}`).join("\n")}`);
  console.log(`Condition: ${conditionPassed ? "PASS" : "no pass"}. Categories: ${categoriesCorrect} correct (${categoriesPassed ? "PASS" : "no pass"}). A person still needs to check every title and description.`);
}
console.log(`\nResults saved to ${out}`);
