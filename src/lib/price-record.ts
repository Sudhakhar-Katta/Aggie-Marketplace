// A line-by-line TypeScript port of the PC prototype's feature_record.py (hand-off SHA-256 7e2d0a8b…f701d).
// Feature record for a used-item listing: field list, validation, merging, and the pricing reply's checks.
// Keep it in step with the Python. Its 29 tests are ported in tests/price-record.test.ts, and parity.json there
// holds Python's own output for made-up inputs. Error messages are close to Python's, but only "no errors"
// versus "some errors" is relied on.
//
// Two rules shape everything below (from the Python):
//   * "unknown" is a legal value for every field. Unknown always has confidence 0. Nothing is guessed silently.
//   * No field holds free text. Every value is a number or a choice from a fixed list, so words written by a
//     stranger in a listing or a photo cannot travel through the record to the pricing step.
import { isDict, isInt, isNum, num, pyEq, pyLoads, pyRound3, pyStrip, type PyFloat } from "./py-json.ts";

export const SCHEMA_VERSION = "0.2";
export const UNKNOWN = "unknown";
export const SOURCES = ["person", "photo", "both", "none"] as const;
// The only free numbers in a record are these three, each held to a plausible range so that a
// number field cannot be used to carry something else, such as a price.
export const MAX_PIECES = 30, MAX_AGE_YEARS = 100, MAX_INCHES = 240;
export const PHOTO_QUALITY = ["good", "usable", "poor", UNKNOWN] as const;
export const CONFLICT_PENALTY = 0.7;

export const ITEM_TYPES = [
  "sofa", "armchair", "office_chair", "dining_chair", "stool", "desk", "dining_table",
  "coffee_table", "side_table", "nightstand", "dresser", "wardrobe", "bookshelf",
  "shelf_unit", "tv_stand", "cabinet", "bed_frame", "mattress", "futon", "lamp",
  "mirror", "rug", "mini_fridge", "microwave", "bicycle", "other",
] as const;
export const SUB_TYPES = [
  "loveseat", "three_seat_sofa", "sectional", "sleeper_sofa", "recliner", "standing_desk",
  "l_shaped_desk", "writing_desk", "computer_desk", "bunk_bed", "loft_bed", "platform_bed",
  "dining_set", "floor_lamp", "desk_lamp", "other",
] as const;
export const SIZE_CLASSES = ["small", "medium", "large", "twin", "twin_xl", "full", "queen", "king"] as const;
export const VISIBLE_MATERIALS = [
  "wood_look", "metal", "glass", "fabric", "leather_look", "plastic", "wicker", "stone_look", "other",
] as const;
export const STATED_MATERIALS = [
  "solid_wood", "engineered_wood", "metal", "glass", "fabric", "leather", "faux_leather",
  "plastic", "wicker", "stone", "foam", "other",
] as const;
export const CONDITIONS = ["new", "like_new", "good", "fair", "poor"] as const;
export const DEFECTS = [
  "stain", "tear", "scratch", "dent", "chip", "crack", "fading", "pilling", "sagging",
  "peeling", "rust", "water_damage", "pet_damage", "broken_part", "wobbly", "odor", "other",
] as const;
export const FEATURES = [
  "storage", "drawers", "shelves", "wheels", "reclining", "adjustable_height", "foldable",
  "extendable", "upholstered", "removable_covers", "headboard", "glass_top", "other",
] as const;
// Starter list, to be reviewed by a person. A brand the seller names that is
// not on it is recorded as "other": the name itself is never passed on.
export const BRANDS = [
  "ikea", "target", "walmart", "amazon_basics", "wayfair", "ashley", "sauder", "zinus",
  "west_elm", "pottery_barn", "crate_and_barrel", "cb2", "article", "room_and_board",
  "ethan_allen", "la_z_boy", "restoration_hardware", "herman_miller", "steelcase",
  "casper", "purple", "sealy", "serta", "tempur_pedic", "other",
] as const;

type Kind = "enum" | "enum_list" | "int" | "num" | "dims";
type Who = "both" | "person" | "photo";
// name -> [kind, allowed values, who may fill it]
// kinds: enum, enum_list, int, num, dims (width/depth/height in inches)
// who:   "both", or "person" for anything a photo cannot show (the vision step
//        must leave these unknown), or "photo" for what only the photo reading gives
export const FIELDS: Readonly<Record<string, readonly [Kind, readonly string[] | null, Who]>> = {
  item_type: ["enum", ITEM_TYPES, "both"],
  sub_type: ["enum", SUB_TYPES, "both"],
  piece_count: ["int", null, "both"],
  size_class: ["enum", SIZE_CLASSES, "person"],
  dimensions_in: ["dims", null, "person"],
  visible_material: ["enum_list", VISIBLE_MATERIALS, "photo"],
  stated_material: ["enum_list", STATED_MATERIALS, "person"],
  visible_condition: ["enum", CONDITIONS, "photo"],
  stated_condition: ["enum", CONDITIONS, "person"],
  defects: ["enum_list", DEFECTS, "both"], // [] means "looked, none found"
  completeness: ["enum", ["complete", "missing_parts"], "both"],
  features: ["enum_list", FEATURES, "both"],
  assembly_required: ["enum", ["yes", "no", "partial"], "person"],
  age_years: ["num", null, "person"],
  brand: ["enum", BRANDS, "person"],
};
const FIELD_NAMES = Object.keys(FIELDS);
/** Python's `name in FIELDS`, which only matches the dict's own keys. */
const isField = (name: unknown): name is string => typeof name === "string" && Object.hasOwn(FIELDS, name);

export const EXTRACTION_FLAGS = ["photo_quality", "personal_info_in_photos", "text_in_photos", "possible_injection"] as const;
export const RECORD_FLAGS = [...EXTRACTION_FLAGS, "conflicts"] as const;

export type Confidence = number | PyFloat;
export interface Entry { value: unknown; confidence: Confidence }
export interface RecordEntry extends Entry { source: (typeof SOURCES)[number] }
export interface Extraction { fields: Record<string, Entry>; flags: Record<string, unknown> }
export interface FeatureRecord { schema_version: string; listing_id: string; fields: Record<string, RecordEntry>; flags: Record<string, unknown> }

/** A listing id is a short code: letters, digits and hyphens only. */
const isCode = (x: unknown) => typeof x === "string" && /^[A-Za-z0-9-]{1,40}$/.test(x);
/** Python's set(dict) == {...}: exactly these keys. */
const hasKeys = (x: Record<string, unknown>, keys: readonly string[]) => {
  const own = Object.keys(x);
  return own.length === keys.length && keys.every(key => Object.hasOwn(x, key));
};
const inRange = (x: unknown, low: number, high: number) => isNum(x) && low <= num(x) && num(x) <= high;

/** An error string if value is not legal for this field, else null. */
function valueError(name: string, value: unknown): string | null {
  const [kind, allowed] = FIELDS[name];
  if (value === UNKNOWN) return null;
  let ok;
  if (kind === "enum") ok = typeof value === "string" && allowed!.includes(value);
  else if (kind === "enum_list") ok = Array.isArray(value) && value.every(v => typeof v === "string" && allowed!.includes(v));
  else if (kind === "int") ok = isInt(value) && 1 <= value && value <= MAX_PIECES;
  else if (kind === "num") ok = inRange(value, 0, MAX_AGE_YEARS);
  else ok = isDict(value) && hasKeys(value, ["width", "depth", "height"])
    && Object.values(value).every(v => v === UNKNOWN || (isNum(v) && 0 < num(v) && num(v) <= MAX_INCHES));
  return ok ? null : `${name}: value is not allowed`;
}

/** who is "person" or "photo" for an extraction, null for a merged record. */
function fieldErrors(fields: unknown, who: "person" | "photo" | null): string[] {
  if (!isDict(fields)) return ["fields: must be an object"];
  const errors: string[] = [];
  for (const name of FIELD_NAMES) if (!Object.hasOwn(fields, name)) errors.push(`${name}: missing (use "unknown" if it cannot be determined)`);
  for (const [name, entry] of Object.entries(fields)) {
    if (!isField(name)) { errors.push(`${name}: not a known field`); continue; }
    const wanted = who ? ["value", "confidence"] : ["value", "confidence", "source"];
    if (!isDict(entry) || !hasKeys(entry, wanted)) { errors.push(`${name}: must have exactly ${[...wanted].sort()}`); continue; }
    const { value, confidence: conf } = entry;
    const error = valueError(name, value);
    if (error) errors.push(error);
    if (!isNum(conf) || !(0 <= num(conf) && num(conf) <= 1)) errors.push(`${name}: confidence must be a number from 0 to 1`);
    else if (value === UNKNOWN && num(conf) !== 0) errors.push(`${name}: unknown must have confidence 0`);
    const allowedWho = FIELDS[name][2];
    if (who) {
      if (value !== UNKNOWN && allowedWho !== "both" && allowedWho !== who) errors.push(`${name}: may only come from a ${allowedWho}; a ${who} source must leave it unknown`);
    } else {
      const src = entry.source;
      if (!SOURCES.some(source => source === src)) errors.push(`${name}: source must be one of ${SOURCES}`);
      else if ((value === UNKNOWN) !== (src === "none")) errors.push(`${name}: source "none" goes with unknown, and only with unknown`);
      else if (src !== "none" && allowedWho !== "both" && src !== allowedWho) errors.push(`${name}: source must be '${allowedWho}'`);
    }
  }
  return errors;
}

function flagErrors(flags: unknown, keys: readonly string[]): string[] {
  if (!isDict(flags) || !hasKeys(flags, keys)) return [`flags: must have exactly ${[...keys].sort()}`];
  const errors: string[] = [];
  for (const key of keys) {
    const value = flags[key];
    let ok;
    if (key === "photo_quality") ok = PHOTO_QUALITY.some(quality => quality === value);
    // Python raises TypeError for a list or dict here. The port reports it as invalid instead.
    else if (key === "conflicts") ok = Array.isArray(value) && value.every(isField);
    else ok = typeof value === "boolean";
    if (!ok) errors.push(`flags.${key}: invalid value`);
  }
  return errors;
}

/** Errors in one source's output. who is "person" or "photo". [] means valid. */
export function validateExtraction(part: unknown, who: "person" | "photo"): string[] {
  if (who !== "person" && who !== "photo") throw new Error('who must be "person" or "photo"');
  if (!isDict(part) || !hasKeys(part, ["fields", "flags"])) return ['extraction: must have exactly "fields" and "flags"'];
  return [...fieldErrors(part.fields, who), ...flagErrors(part.flags, EXTRACTION_FLAGS)];
}

/** Errors in a merged feature record. [] means valid. */
export function validateRecord(record: unknown): string[] {
  if (!isDict(record) || !hasKeys(record, ["schema_version", "listing_id", "fields", "flags"])) return ["record: must have exactly schema_version, listing_id, fields, flags"];
  const errors: string[] = [];
  if (record.schema_version !== SCHEMA_VERSION) errors.push(`schema_version: expected '${SCHEMA_VERSION}'`);
  if (!isCode(record.listing_id)) errors.push("listing_id: must be a short code of letters, digits and hyphens");
  return [...errors, ...fieldErrors(record.fields, null), ...flagErrors(record.flags, RECORD_FLAGS)];
}

/** Python's str.count: non-overlapping matches, from the left. */
function countOf(text: string, part: string): number {
  let count = 0;
  for (let i = text.indexOf(part); i !== -1; i = text.indexOf(part, i + part.length)) count++;
  return count;
}

/**
 * The one JSON object a reply consists of, or null.
 *
 * Fixed rule: the reply must be exactly one JSON object. A single code fence around it is
 * tolerated. Text before or after it, or a reply split into several blocks, is not: that
 * reply cannot be used and counts as a miss.
 */
export function parseReply(text: string | null | undefined): Record<string, unknown> | null {
  let body = pyStrip(text || "");
  if (body.startsWith("```") && body.endsWith("```") && countOf(body, "```") === 2) {
    const newline = body.indexOf("\n");
    body = pyStrip((newline === -1 ? body : body.slice(newline + 1)).slice(0, -3));
  }
  let value: unknown;
  try { value = pyLoads(body); } catch { return null; }
  return isDict(value) ? value : null;
}

/** Errors in the pricing step's answer. [] means valid. */
export function validateSuggestion(suggestion: unknown): string[] {
  const keys = ["low_usd", "typical_usd", "high_usd", "reason", "drivers"];
  if (!isDict(suggestion) || !hasKeys(suggestion, keys)) return [`suggestion: must have exactly ${[...keys].sort()}`];
  const errors: string[] = [];
  const prices = [suggestion.low_usd, suggestion.typical_usd, suggestion.high_usd];
  if (!prices.every(isNum)) errors.push("prices: must be numbers");
  // strict, so that a range can always be widened on both sides when it is calibrated
  else if (!(0 < num(prices[0]) && num(prices[0]) < num(prices[1]) && num(prices[1]) < num(prices[2]))) errors.push("prices: need 0 < low < typical < high");
  if (typeof suggestion.reason !== "string" || !pyStrip(suggestion.reason)) errors.push("reason: must be a non-empty string");
  const drivers = suggestion.drivers;
  if (!Array.isArray(drivers) || drivers.length === 0) errors.push("drivers: must be a non-empty list");
  else for (const d of drivers) {
    // Python raises TypeError when "feature" is a list or dict. The port reports it as invalid instead.
    if (!isDict(d) || !hasKeys(d, ["feature", "effect", "note"]) || !isField(d.feature)
      || !["raises", "lowers", "widens_range"].some(effect => effect === d.effect) || typeof d.note !== "string") errors.push("drivers: invalid entry");
  }
  return errors;
}

/** Combine one field from both sources. Returns [entry, conflict]. */
function mergeField(name: string, person: Entry, photo: Entry): [RecordEntry, boolean] {
  const { value: sv, confidence: sc } = person, { value: pv, confidence: pc } = photo;
  if (sv === UNKNOWN && pv === UNKNOWN) return [{ value: UNKNOWN, confidence: 0, source: "none" }, false];
  if (pv === UNKNOWN) return [{ value: sv, confidence: sc, source: "person" }, false];
  if (sv === UNKNOWN) return [{ value: pv, confidence: pc, source: "photo" }, false];
  if (FIELDS[name][0] === "enum_list") {
    const union = [...(sv as string[]), ...(pv as string[]).filter(v => !(sv as string[]).includes(v))];
    // Python's max() keeps the first of two equal values.
    return [{ value: union, confidence: num(pc) > num(sc) ? pc : sc, source: "both" }, false];
  }
  // two independent readings agree: more confident than either alone
  if (pyEq(sv, pv)) return [{ value: sv, confidence: pyRound3(1 - (1 - num(sc)) * (1 - num(pc))), source: "both" }, false];
  // disagreement: keep the more confident reading (the person on a tie),
  // mark it down, and report it
  if (num(pc) > num(sc)) return [{ value: pv, confidence: pyRound3(num(pc) * CONFLICT_PENALTY), source: "photo" }, true];
  return [{ value: sv, confidence: pyRound3(num(sc) * CONFLICT_PENALTY), source: "person" }, true];
}

/**
 * Combine a person's checked details and the photo reading into one record.
 * Throws if either input, or the result, is not valid.
 */
export function merge(listingId: string, personPart: Extraction, photoPart: Extraction): FeatureRecord {
  for (const [who, part] of [["person", personPart], ["photo", photoPart]] as const) {
    const errors = validateExtraction(part, who);
    if (errors.length) throw new Error(`${who} extraction invalid: ${errors.join("; ")}`);
  }
  const fields: Record<string, RecordEntry> = {}, conflicts: string[] = [];
  for (const name of FIELD_NAMES) {
    const [entry, conflict] = mergeField(name, personPart.fields[name], photoPart.fields[name]);
    fields[name] = entry;
    if (conflict) conflicts.push(name);
  }
  const sf = personPart.flags, pf = photoPart.flags;
  const record: FeatureRecord = {
    schema_version: SCHEMA_VERSION,
    listing_id: listingId,
    fields,
    flags: {
      photo_quality: pf.photo_quality,
      personal_info_in_photos: pf.personal_info_in_photos,
      text_in_photos: pf.text_in_photos,
      possible_injection: sf.possible_injection || pf.possible_injection,
      conflicts,
    },
  };
  const errors = validateRecord(record);
  if (errors.length) throw new Error(`merged record invalid: ${errors.join("; ")}`);
  return record;
}

/** An extraction in which every field is unknown (a source that gave nothing). */
export function blankExtraction(): Extraction {
  return {
    fields: Object.fromEntries(FIELD_NAMES.map(name => [name, { value: UNKNOWN, confidence: 0 }])),
    flags: { photo_quality: UNKNOWN, personal_info_in_photos: false, text_in_photos: false, possible_injection: false },
  };
}

/** The field list for a prompt: one line per field this source may fill. */
export function allowedValuesText(who: "person" | "photo"): string {
  return FIELD_NAMES.map(name => {
    const [kind, allowed, allowedWho] = FIELDS[name];
    if (allowedWho !== "both" && allowedWho !== who) return `- ${name}: always "unknown" for you`;
    if (kind === "enum") return `- ${name}: one of ${allowed!.join(", ")}`;
    if (kind === "enum_list") return `- ${name}: a list, each item one of ${allowed!.join(", ")}`;
    if (kind === "int") return `- ${name}: a whole number, 1 or more`;
    if (kind === "num") return `- ${name}: a number`;
    return `- ${name}: {"width": n, "depth": n, "height": n} in inches; any side may be "unknown"`;
  }).join("\n");
}

function valueSchema(name: string): object {
  const [kind, allowed] = FIELDS[name];
  const unknown = { const: UNKNOWN };
  if (kind === "enum") return { enum: [...allowed!, UNKNOWN] };
  if (kind === "enum_list") return { anyOf: [{ type: "array", items: { enum: [...allowed!] } }, unknown] };
  if (kind === "int") return { anyOf: [{ type: "integer", minimum: 1, maximum: MAX_PIECES }, unknown] };
  if (kind === "num") return { anyOf: [{ type: "number", minimum: 0, maximum: MAX_AGE_YEARS }, unknown] };
  const side = { anyOf: [{ type: "number", exclusiveMinimum: 0, maximum: MAX_INCHES }, unknown] };
  return { anyOf: [
    { type: "object", additionalProperties: false, required: ["width", "depth", "height"], properties: { width: side, depth: side, height: side } },
    unknown,
  ] };
}

/**
 * JSON Schema (draft 2020-12) for the merged record, built from FIELDS.
 *
 * It documents the shape. The rules that tie parts together (unknown means
 * confidence 0 and source "none"; which source may fill which field) are
 * enforced by validateRecord().
 */
export function jsonSchema(): object {
  const field = (name: string) => {
    const who = FIELDS[name][2];
    return {
      type: "object", additionalProperties: false,
      required: ["value", "confidence", "source"],
      properties: {
        value: valueSchema(name),
        confidence: { type: "number", minimum: 0, maximum: 1 },
        source: { enum: who === "both" ? [...SOURCES] : [who, "none"] },
      },
    };
  };
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Listing feature record",
    type: "object", additionalProperties: false,
    required: ["schema_version", "listing_id", "fields", "flags"],
    properties: {
      schema_version: { const: SCHEMA_VERSION },
      listing_id: { type: "string", pattern: "^[A-Za-z0-9-]{1,40}$" },
      fields: {
        type: "object", additionalProperties: false,
        required: [...FIELD_NAMES],
        properties: Object.fromEntries(FIELD_NAMES.map(name => [name, field(name)])),
      },
      flags: {
        type: "object", additionalProperties: false,
        required: [...RECORD_FLAGS],
        properties: {
          photo_quality: { enum: [...PHOTO_QUALITY] },
          personal_info_in_photos: { type: "boolean" },
          text_in_photos: { type: "boolean" },
          possible_injection: { type: "boolean" },
          conflicts: { type: "array", items: { enum: [...FIELD_NAMES] } },
        },
      },
    },
  };
}
