// Server only: price suggestions for sellers. The switches, the two Claude requests, the reply checks and the request handler.
// It runs the PC prototype's tested chain exactly (price-features.ts): text details from the title and description,
// person_part, a merge with a blank photo part, then the pricing call. That's 2 Claude calls per request, or 3 when one
// reply fails its checks and is asked for again (see handlePriceRequest).
// The route creates the Claude client, so tests can use a fake one. A failed request or a retry logs one fixed reason code, and nothing else is logged.
// Never log titles, descriptions, photos, prompts, replies, prices, tokens or error text.
import type Anthropic from "@anthropic-ai/sdk";
import { hasUcDavisAccess, type AccessToken } from "./access.ts";
import { noStore, photoError, readJsonBody, SIGN_IN_WITH_GOOGLE, type BodyError, type UsageResult } from "./listing-suggestions-server.ts";
import { check, personPart, pricingMessage, T2_FIELDS, t2Prompt, type DetailsRow, type PriceContext } from "./price-features.ts";
import { blankExtraction, merge, parseReply, validateSuggestion, type FeatureRecord } from "./price-record.ts";
import { capNote, PRICE_UNAVAILABLE, priceDetailsProblem, PRICE_DETAILS_NEEDED, type PriceDriver, type PriceSuggestion } from "./price-suggestions.ts";
import { isDict, num, type PyFloat } from "./py-json.ts";

type ClaudeRequest = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type ClaudeReply = Anthropic.Beta.Messages.BetaMessage;

// ---- Settings ----
// The effort and system prompt the PC's runs used. Those runs used claude-opus-5-5, so claude-opus-5-6 hasn't been tested.
// A run only counted if the model that answered was the one asked for.
export const PRICE_MODEL = "claude-opus-5-6";
export const PRICE_EFFORT = "high";
/**
 * Models whose price suggestions may be shown. The feature stays off unless PRICE_MODEL is listed, and only listed
 * models' replies are used.
 *
 * Empty since the move to claude-opus-5-6 (2026-12-22), so the price guide is off. The decision and tests below covered
 * claude-opus-5-5 only.
 *
 * Tony decided to turn it on (2026-12-02, relayed by the orchestrator, after being told no feature had passed its
 * test): "it is fine to turn on the claude features -- we need to test and ensure that they work." It rests on:
 *   - a live test of this app's own request on 2026-12-02: 9 guides, 0 misses, and every browser check passed.
 *     That tests behaviour, not accuracy.
 *   - accuracy on 142 held-out 2023 Northeast Craigslist listings (the PC's app-route test, route d): about 50%
 *     typical error, about 12% low.
 *   - The plan's 40% limit was not met, and there's no Davis check.
 * Listing a model doesn't turn anything on in production: that also needs ANTHROPIC_API_KEY and AI_PRICE_SUGGESTIONS=on
 * in the hosting config, and a deploy.
 * Clear this list whenever the model, effort, either prompt, the mapping, PRICE_ROUTE, the context or the photo settings change.
 */
export const PRICE_TESTED_MODELS: readonly string[] = [];
/**
 * Route "d" also sends the seller's first photo to the pricing call, before the text. Route "c" prices from the
 * text details only. The PC's pricing comparison (167 held-out 2023 listings, Qwen's details) found route (d) clearly
 * better: average log error 0.64 against 0.95, with route (c) about 30% low. It sent one photo, so the app sends one.
 * Route (c) stays supported until the PC's app-route test, using Claude's own details, has the final say.
 * Clear PRICE_TESTED_MODELS if this changes.
 */
export const PRICE_ROUTE: "c" | "d" = "d";
/**
 * Tony chose 'Asking price' (2026-12-02). The Davis context is still untested: the PC tested 'US north-east, autumn 2023'.
 */
export function priceContext(now: number): PriceContext {
  const month = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(now);
  return { priceType: "asking price", marketAndTime: `Davis, California, ${month}` };
}
/** The record's listing ID. Any code the validator accepts will do (hand-off supplement, step 5), so Claude never sees the real ID. */
export const PRICE_RECORD_ID = "listing-1";
const SYSTEM_PROMPT = "You answer exactly what the user's message asks, using only what is in the message.";
// The tested replies used at most 930 output tokens, thinking included. A cut-off reply is a miss.
const MAX_TOKENS = 8000;

/** On only with a key, its own switch, and PRICE_MODEL in the tested list. Anything else is off. */
export function priceSuggestionsEnabled(env: Record<string, string | undefined>, testedModels = PRICE_TESTED_MODELS): boolean {
  return Boolean(env.ANTHROPIC_API_KEY?.trim()) && env.AI_PRICE_SUGGESTIONS === "on" && testedModels.includes(PRICE_MODEL);
}

// ---- Claude requests ----
function claudeRequest(content: string | Anthropic.Beta.Messages.BetaContentBlockParam[]): ClaudeRequest {
  // Thinking is always on for this model and runs adaptively when left out, as in the tested runs. No structured
  // outputs: the reply is plain JSON, checked by the hand-off's rules. No fallbacks: an untested model's reply is never used.
  return { model: PRICE_MODEL, max_tokens: MAX_TOKENS, system: SYSTEM_PROMPT, messages: [{ role: "user", content }], output_config: { effort: PRICE_EFFORT } };
}

/** Call 1: the nine text details, from the seller's title and description only. */
export function buildDetailsRequest(title: string, description: string): ClaudeRequest {
  return claudeRequest(t2Prompt(title, description));
}

/** Call 2: the price, from the record alone, with the photo first in route (d). */
export function buildPricingRequest(record: FeatureRecord, photo: string | null, context: PriceContext): ClaudeRequest {
  const text = pricingMessage(record, photo !== null, context);
  if (photo === null) return claudeRequest(text);
  return claudeRequest([{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo } }, { type: "text", text }]);
}

// ---- Claude replies ----
/** Why a reply can't be used, as a fixed code for the log, or null if it can: it didn't finish, or a model that isn't tested answered. */
export function replyProblem(message: ClaudeReply, testedModels = PRICE_TESTED_MODELS): "refused" | "cut-off" | "not-finished" | "untested-model" | null {
  // Check this before reading any content, because a refused or cut-off reply can't be trusted.
  if (message.stop_reason === "refusal") return "refused";
  if (message.stop_reason === "max_tokens") return "cut-off";
  if (message.stop_reason !== "end_turn") return "not-finished";
  const answeredBy = [message.model, ...(message.usage.iterations ?? []).flatMap(entry => entry.type === "fallback_message" ? [entry.model] : [])];
  return answeredBy.every(model => testedModels.includes(model)) ? null : "untested-model";
}

/** A reply's text, or null if it can't be used (see replyProblem). */
export function replyText(message: ClaudeReply, testedModels = PRICE_TESTED_MODELS): string | null {
  return replyProblem(message, testedModels) ? null : message.content.map(block => block.type === "text" ? block.text : "").join("");
}

/**
 * What the seller sees, or null. The hand-off's parse_reply and validate_suggestion decide. Two app rules are added:
 * every price must be finite (Python's check lets "high_usd": Infinity through), and each driver's note is cut to
 * DRIVER_NOTE_MAX characters. Drivers keep Claude's order (most important first); validate_suggestion has already
 * checked each one names a record field and an allowed effect.
 */
export function readSuggestion(text: string): PriceSuggestion | null {
  const reply = parseReply(text);
  if (!reply || validateSuggestion(reply).length) return null;
  const [low, typical, high] = [reply.low_usd, reply.typical_usd, reply.high_usd].map(price => num(price as number | PyFloat));
  if (![low, typical, high].every(Number.isFinite)) return null;
  const drivers = (reply.drivers as PriceDriver[]).map(({ feature, effect, note }) => ({ feature, effect, note: capNote(note) }));
  return { low, typical, high, reason: reply.reason as string, drivers };
}

/**
 * Why readSuggestion() showed nothing, as a fixed code for the log: the reply wasn't exactly one JSON object, or the
 * part that failed the checks (its keys, prices, reason or drivers). It never includes anything from the reply.
 */
export function suggestionProblem(text: string): string {
  const reply = parseReply(text);
  if (!reply) return "pricing-parse";
  const [error] = validateSuggestion(reply);
  // Each validator message starts with the part that failed. With no message, a price wasn't finite (readSuggestion's own rule).
  const part = ["suggestion", "prices", "reason", "drivers"].find(name => error?.startsWith(`${name}:`)) ?? "prices";
  return `pricing-invalid-${part === "suggestion" ? "keys" : part}`;
}

// ---- Request body ----
type PriceInput = { title: string; description: string; photo: string | null };
const tooLarge: BodyError = { error: "This photo is too large. Use one photo of 1 MB or less.", status: 413 };
const invalidRequest: BodyError = { error: "Invalid price request.", status: 400 };

/** Reads { title, description } in route (c), or { title, description, photo } with one base64 JPEG in route (d). */
export async function readPriceRequest(request: Request, route = PRICE_ROUTE): Promise<PriceInput | BodyError> {
  const read = await readJsonBody(request);
  if ("error" in read) return read.status === 413 ? tooLarge : invalidRequest;
  const { body } = read;
  const keys = route === "d" ? ["title", "description", "photo"] : ["title", "description"];
  if (!isDict(body) || Object.keys(body).length !== keys.length || !keys.every(key => Object.hasOwn(body, key))) return invalidRequest;
  const { title, description } = body;
  if (typeof title !== "string" || typeof description !== "string" || priceDetailsProblem(title, description)) return { error: PRICE_DETAILS_NEEDED, status: 400 };
  if (route === "c") return { title: title.trim(), description: description.trim(), photo: null };
  const error = photoError(body.photo);
  if (error) return error.status === 413 ? tooLarge : error;
  return { title: title.trim(), description: description.trim(), photo: body.photo as string };
}

// ---- Request handler ----
const limitMessages = {
  "student-limit": "You've reached today's limit for price guides. You can still choose your own price.",
  "site-limit": "Price guides have reached today's limit for the whole site. You can still choose your own price.",
};

export interface PriceDeps {
  /** From priceSuggestionsEnabled(). */
  enabled: boolean;
  /** Throws if the token isn't valid. Returns null if it can't be checked. Returns the whole decoded token, which hasUcDavisAccess checks. */
  verifyToken(token: string): Promise<(AccessToken & { uid: string }) | null>;
  /** Counts one request (both calls) in priceUsage. */
  claimUsage(uid: string): Promise<UsageResult>;
  callClaude(request: ClaudeRequest): Promise<ClaudeReply>;
  now(): number;
  /** Gets the one line a failed request logs. Defaults to console.warn. */
  log?(line: string): void;
}

/**
 * The order matters: check sign-in, access and the switch before reading the body, count usage only for a valid body
 * and before the first call, and stop before the second call if the first can't be used or the seller left.
 *
 * Every failure logs one line, "price-suggestion: failed (<reason>)", so the server log shows which exit was taken.
 * Each reason is a fixed code from this file (the README lists them). A Claude call that throws also logs the API's
 * HTTP status, if the error has one. The seller's message doesn't change.
 *
 * One retry per request (Tony's decision, 2026-12-02): a reply that finished but fails parsing or validation is asked
 * for once more, with the same request, and logs "price-suggestion: retrying (<reason>)". It isn't counted again in
 * priceUsage, so one request is 3 Claude calls at most. Never retried: a call that threw, a refused or cut-off reply,
 * an untested model, or anything after the seller left.
 */
export async function handlePriceRequest(request: Request, deps: PriceDeps, { testedModels = PRICE_TESTED_MODELS, route = PRICE_ROUTE } = {}): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  const fail = (reason: string, error: string, status: number) => {
    log(`price-suggestion: failed (${reason})`);
    return Response.json({ error }, { status, headers: noStore });
  };
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return fail("no-token", "Student sign-in required.", 401);
  let identity;
  try { identity = await deps.verifyToken(token); } catch { return fail("bad-token", "Sign in again to continue.", 401); }
  if (!identity) return fail("auth-unavailable", PRICE_UNAVAILABLE, 503);
  if (!hasUcDavisAccess(identity)) return fail("not-ucdavis-google", SIGN_IN_WITH_GOOGLE, 403);
  if (!deps.enabled) return fail("switched-off", PRICE_UNAVAILABLE, 503);
  // Where a thrown error came from, for the log.
  let step: "request" | "usage" | "details-call" | "details-reply" | "pricing-call" | "pricing-reply" = "request";
  let retried = false;
  /** True if the call whose reply failed its checks should be sent again: once per request, and not if the seller left. */
  const retry = (reason: string) => {
    if (retried || request.signal.aborted) return false;
    retried = true;
    log(`price-suggestion: retrying (${reason})`);
    return true;
  };
  try {
    const input = await readPriceRequest(request, route);
    if ("error" in input) return fail(input.status === 413 ? "body-too-large" : "bad-body", input.error, input.status);
    // If the seller left, don't use up a request.
    if (request.signal.aborted) return fail("aborted", PRICE_UNAVAILABLE, 503);
    step = "usage";
    const usage = await deps.claimUsage(identity.uid);
    if (usage !== "ok") return fail(usage, limitMessages[usage], 429);

    // Call 1, then the tested mapping: features.check, person_part (0.7, age 0 as unknown), and a blank photo part.
    const detailsRequest = buildDetailsRequest(input.title, input.description);
    let row: DetailsRow;
    for (;;) {
      step = "details-call";
      const details = await deps.callClaude(detailsRequest);
      step = "details-reply";
      const detailsText = replyText(details, testedModels);
      if (detailsText === null) return fail(`details-${replyProblem(details, testedModels)}`, PRICE_UNAVAILABLE, 503);
      const [checked, reset] = check(T2_FIELDS, detailsText);
      if (reset !== null) { row = checked; break; }
      // App rule: a details reply that isn't a JSON object is never priced. Python would go on and price nine unknowns.
      if (!retry("details-parse")) return fail("details-parse", PRICE_UNAVAILABLE, 503);
    }
    const record = merge(PRICE_RECORD_ID, personPart(row), blankExtraction());
    if (request.signal.aborted) return fail("aborted", PRICE_UNAVAILABLE, 503);

    // Call 2: the price. A miss, or any failed check, shows nothing.
    const pricingRequest = buildPricingRequest(record, input.photo, priceContext(deps.now()));
    for (;;) {
      step = "pricing-call";
      const pricing = await deps.callClaude(pricingRequest);
      step = "pricing-reply";
      const pricingText = replyText(pricing, testedModels);
      if (pricingText === null) return fail(`pricing-${replyProblem(pricing, testedModels)}`, PRICE_UNAVAILABLE, 503);
      const suggestion = readSuggestion(pricingText);
      if (suggestion) return Response.json(suggestion, { headers: noStore });
      const problem = suggestionProblem(pricingText);
      if (!retry(problem)) return fail(problem, PRICE_UNAVAILABLE, 503);
    }
  } catch (error) {
    // Don't log or return the error, because it could include the seller's text, the photo or account details.
    // Log only the step it came from and, for a Claude call, the API's HTTP status (the SDK's APIError.status).
    if (request.signal.aborted) return fail("aborted", PRICE_UNAVAILABLE, 503);
    const status = step.endsWith("-call") ? (error as { status?: unknown } | null)?.status : undefined;
    return fail(Number.isInteger(status) ? `${step}-error, status ${status}` : `${step}-error`, PRICE_UNAVAILABLE, 503);
  }
}
