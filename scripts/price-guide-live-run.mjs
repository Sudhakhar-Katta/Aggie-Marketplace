// Runs the app's price guide on a set of listings with real Claude calls, through the app's own handler
// (handlePriceRequest: buildDetailsRequest, check, personPart, merge, buildPricingRequest, replyText, readSuggestion).
// Only sign-in and the daily count are faked. Nothing is written to Firestore or the site.
//
//   node --experimental-strip-types scripts/price-guide-live-run.mjs <listings.json> --out <results.json>
//   Add --run to make paid calls (needs ANTHROPIC_API_KEY in this process only; never print or save it).
//   --budget <dollars> (default 2), --max-calls <n> (default 50), --spent <dollars> and --calls-used <n> count earlier calls.
//
// listings.json: [{ "id": "listing-01", "title": "...", "description": "...", "photo": "photo.jpg" }]  (photo optional;
// a relative path is read from the listings file's folder). With a photo the run uses route (d), the app's default.
// Without one it uses route (c) and says so, because route (d) can't run without a photo.
// The photo goes through claudePhoto() in Chrome, as in the app (JPEG 0.85, longest side 1,200 px).
// Costs use claude-opus-5-5's list prices: $4 per million input tokens (images count as input) and $20 per million output.
// Before every call, the run stops if one more call could push the total past the budget.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { claudePhoto } from "../src/lib/claude-photo.ts";
import { check, T2_FIELDS } from "../src/lib/price-features.ts";
import { parseReply, validateSuggestion } from "../src/lib/price-record.ts";
import { handlePriceRequest, PRICE_MODEL, readSuggestion, replyText } from "../src/lib/price-suggestions-server.ts";

const INPUT_PER_TOKEN = 4 / 1e6, OUTPUT_PER_TOKEN = 20 / 1e6;
const MAX_TOKENS = 8000; // the app's own cap per call
const TIMEOUT_MS = 45_000; // the route's own timeout per call
function stop(message) { console.error(message); process.exit(1); }

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  run: { type: "boolean" }, out: { type: "string" }, budget: { type: "string", default: "2" }, "max-calls": { type: "string", default: "50" },
  spent: { type: "string", default: "0" }, "calls-used": { type: "string", default: "0" },
} });
if (positionals.length !== 1 || !existsSync(positionals[0])) stop("Add the path to the listings file. See the notes at the top of this script.");
if (!values.out) stop("Add --out <results.json>.");
const budget = Number(values.budget), maxCalls = Number(values["max-calls"]);
let spent = Number(values.spent), callsUsed = Number(values["calls-used"]);
if (![budget, maxCalls, spent, callsUsed].every(Number.isFinite)) stop("--budget, --max-calls, --spent and --calls-used must be numbers.");
const folder = dirname(resolve(positionals[0]));
const listings = JSON.parse(readFileSync(positionals[0], "utf8"));
if (!Array.isArray(listings) || !listings.length) stop("The listings file must be a non-empty JSON list.");
for (const item of listings) {
  if (typeof item.id !== "string" || typeof item.title !== "string" || typeof item.description !== "string") stop("Each listing needs a string id, title and description.");
  if (item.photo !== undefined && !existsSync(resolve(folder, item.photo))) stop(`${item.id}: photo not found.`);
}
// The worst case for one call: the app's output cap, plus a generous input allowance (text and one photo).
const worstCall = MAX_TOKENS * OUTPUT_PER_TOKEN + 8000 * INPUT_PER_TOKEN;
const routes = listings.map(item => item.photo ? "d" : "c");
console.log(`${listings.length} listings: ${routes.filter(route => route === "d").length} route (d) with a photo, ${routes.filter(route => route === "c").length} route (c) without.`);
console.log(`At most ${listings.length * 2} calls. Already used: ${callsUsed} calls, $${spent.toFixed(4)}. Limits: ${maxCalls} calls, $${budget.toFixed(2)}.`);
if (!values.run) { console.log("Dry run: no calls made. Add --run to make paid calls."); process.exit(0); }
if (!process.env.ANTHROPIC_API_KEY?.trim()) stop("Set ANTHROPIC_API_KEY for this process only.");

// Photos are prepared like the app does it, in Chrome, before any paid call.
const types = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const photos = new Map();
if (listings.some(item => item.photo)) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    for (const item of listings.filter(entry => entry.photo)) {
      const type = types[extname(item.photo).toLowerCase()];
      if (!type) stop(`${item.id}: use a JPG, PNG or WebP photo.`);
      photos.set(item.id, await page.evaluate(async ([code, data, mime]) => {
        const claudePhoto = new Function(`return (${code})`)();
        return claudePhoto(await (await fetch(`data:${mime};base64,${data}`)).blob());
      }, [claudePhoto.toString(), readFileSync(resolve(folder, item.photo)).toString("base64"), type]));
    }
  } finally { await browser.close(); }
}

const { default: Anthropic } = await import("@anthropic-ai/sdk");
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: TIMEOUT_MS, logLevel: "off" });
const results = [];
// The handler turns any error from a call into a plain 503, so a budget stop is flagged here as well as thrown.
let stopped = null;

for (const [index, item] of listings.entries()) {
  const route = routes[index];
  const calls = [];
  const deps = {
    enabled: true,
    now: () => Date.now(),
    verifyToken: async () => ({ uid: "local-live-check", firebase: { sign_in_provider: "custom" }, ucdavis: true }),
    claimUsage: async () => "ok",
    callClaude: async params => {
      const call = calls.length === 0 ? "details" : "pricing";
      if (callsUsed + 1 > maxCalls) stopped = `call limit of ${maxCalls} reached`;
      else if (spent + worstCall > budget) stopped = `one more call could pass $${budget.toFixed(2)} (spent $${spent.toFixed(4)})`;
      if (stopped) { calls.push({ call, error: `not made: ${stopped}` }); throw new Error(stopped); }
      callsUsed++;
      const started = Date.now();
      let message;
      // A failed call may still be charged, but it returns no usage to count. It's reported as a failure.
      try { message = await client.beta.messages.create(params, { signal: AbortSignal.timeout(TIMEOUT_MS) }); } catch (error) {
        calls.push({ call, error: `${error?.constructor?.name ?? "Error"}${error?.status ? ` ${error.status}` : ""}`, seconds: (Date.now() - started) / 1000 });
        throw error;
      }
      const { input_tokens = 0, output_tokens = 0, cache_creation_input_tokens = 0, cache_read_input_tokens = 0 } = message.usage;
      const cost = (input_tokens + cache_creation_input_tokens + cache_read_input_tokens) * INPUT_PER_TOKEN + output_tokens * OUTPUT_PER_TOKEN;
      spent += cost;
      const text = message.content.map(block => block.type === "text" ? block.text : "").join("");
      calls.push({ call, model: message.model, stop_reason: message.stop_reason, input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens, cost, seconds: (Date.now() - started) / 1000, text, iterations: message.usage.iterations ?? null, message });
      return message;
    },
  };
  const body = { title: item.title, description: item.description, ...(route === "d" ? { photo: photos.get(item.id) } : {}) };
  const request = new Request("http://localhost/api/price-suggestion", { method: "POST", headers: { authorization: "Bearer local-live-check", "content-type": "application/json" }, body: JSON.stringify(body) });
  const result = await handlePriceRequest(request, deps, { testedModels: [PRICE_MODEL], route });
  const status = result.status, response = await result.json();
  // The handler hides why a guide wasn't shown, so work it out again from the saved replies.
  let miss = null;
  if (status !== 200) {
    const [details, pricing] = calls;
    if (!details) miss = status === 400 || status === 413 ? `not sent: ${response.error}` : `no call made (${status})`;
    else if (details.error) miss = `details call failed: ${details.error}`;
    else if (details.stop_reason !== "end_turn") miss = `details call stopped: ${details.stop_reason}`;
    else if (replyText(details.message, [PRICE_MODEL]) === null) miss = `details answered by an untested model: ${details.model}`;
    else if (check(T2_FIELDS, details.text)[1] === null) miss = "details reply wasn't a JSON object";
    else if (!pricing) miss = "pricing call not made";
    else if (pricing.error) miss = `pricing call failed: ${pricing.error}`;
    else if (pricing.stop_reason !== "end_turn") miss = `pricing call stopped: ${pricing.stop_reason}`;
    else if (replyText(pricing.message, [PRICE_MODEL]) === null) miss = `pricing answered by an untested model: ${pricing.model}`;
    else if (!parseReply(pricing.text)) miss = "pricing reply isn't exactly one JSON object";
    else if (validateSuggestion(parseReply(pricing.text)).length) miss = `pricing reply failed validate_suggestion: ${validateSuggestion(parseReply(pricing.text)).join("; ")}`;
    else if (!readSuggestion(pricing.text)) miss = "a price wasn't a finite number";
    else miss = `failed (${status})`;
  }
  const details = calls[0] ? check(T2_FIELDS, calls[0].text)[0] : null;
  results.push({ id: item.id, route, status, guide: status === 200 ? response : null, miss, details, calls: calls.map(({ message, ...rest }) => rest) });
  const last = results.at(-1);
  console.log(`${item.id}: route (${route}) ${status === 200 ? `$${response.typical} ($${response.low}-$${response.high})` : `no guide: ${miss}`}. Total $${spent.toFixed(4)}, ${callsUsed} calls.`);
  writeFileSync(values.out, JSON.stringify({ model: PRICE_MODEL, spent, callsUsed, budget, maxCalls, stopped, results }, null, 1) + "\n");
  if (stopped || (last.calls.length === 0 && status !== 400 && status !== 413)) break;
}
writeFileSync(values.out, JSON.stringify({ model: PRICE_MODEL, spent, callsUsed, budget, maxCalls, stopped, results }, null, 1) + "\n");
console.log(stopped ? `Stopped early: ${stopped}.` : "Finished.");
console.log(`Total: $${spent.toFixed(4)} in ${callsUsed} calls (including ${values["calls-used"]} earlier ones).`);
