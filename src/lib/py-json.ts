// Python behaviour that the price ports (price-record.ts, price-features.ts) depend on, so they give the same
// answers and the same prompt text as the PC's Python. Each function is checked against Python's own output in
// tests/price-record.test.ts (tests/fixtures/price-handoff/parity.json).

/**
 * A Python float with a whole-number value, such as 3.0. JavaScript has one number type, so this keeps the
 * difference Python sees: `3.0` fails an int check, and json.dumps prints it as `3.0`. Numbers that aren't whole
 * are always floats in Python, so they stay plain numbers.
 */
export class PyFloat {
  readonly value: number;
  constructor(value: number) { this.value = value; }
}

export const isNum = (x: unknown): x is number | PyFloat => typeof x === "number" || x instanceof PyFloat;
/** The value of a number that isNum() accepted. */
export const num = (x: number | PyFloat): number => x instanceof PyFloat ? x.value : x;
/** Python's isinstance(x, int) and not isinstance(x, bool). */
export const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
/** Python's isinstance(x, dict) for parsed JSON. */
export const isDict = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x) && !(x instanceof PyFloat);

/** Python's json.loads, keeping whole-number floats as PyFloat. Throws on invalid JSON (and, unlike Python, on NaN and Infinity). */
export function pyLoads(text: string): unknown {
  // Node 21+ passes each number's source text to the reviver, so `3.0` and `3` can be told apart.
  const reviver = (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === "number" && Number.isInteger(value) && /[.eE]/.test(context?.source ?? "") ? new PyFloat(value) : value;
  return JSON.parse(text, reviver as (key: string, value: unknown) => unknown);
}

/** Python's repr() of a float, as json.dumps writes it (NaN and Infinity as json.dumps spells them). */
export function pyFloatRepr(x: number): string {
  if (Number.isNaN(x)) return "NaN";
  if (!Number.isFinite(x)) return x > 0 ? "Infinity" : "-Infinity";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  // toExponential() with no argument gives the shortest digits that round-trip, as Python's repr does.
  const [mantissa, exponent] = Math.abs(x).toExponential().split("e");
  const digits = mantissa.replace(".", "");
  const point = Number(exponent) + 1; // where the decimal point goes, counted from the left of `digits`
  let text;
  if (point <= -4 || point > 16) {
    const exp = point - 1;
    text = `${digits[0]}${digits.length > 1 ? `.${digits.slice(1)}` : ""}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  } else if (point <= 0) text = `0.${"0".repeat(-point)}${digits}`;
  else if (point < digits.length) text = `${digits.slice(0, point)}.${digits.slice(point)}`;
  else text = `${digits}${"0".repeat(point - digits.length)}.0`;
  return x < 0 ? `-${text}` : text;
}

const ESCAPES: Record<string, string> = { '"': '\\"', "\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t", "\b": "\\b", "\f": "\\f" };
/** Python's json.dumps of a string (ensure_ascii: everything outside space to ~ is escaped). */
function pyString(s: string): string {
  return `"${s.replace(/[\\"]|[^ -~]/g, c => ESCAPES[c] ?? `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}"`;
}

/** Python's json.dumps(value) with its defaults: one line, ", " and ": " separators, keys in insertion order. */
export function pyDumps(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (value === true) return "true";
  if (value === false) return "false";
  if (value instanceof PyFloat) return pyFloatRepr(value.value);
  // A whole JavaScript number is a Python int here (whole floats are PyFloat). BigInt prints every digit, as Python does.
  if (typeof value === "number") return Number.isInteger(value) ? BigInt(value).toString() : pyFloatRepr(value);
  if (typeof value === "string") return pyString(value);
  if (Array.isArray(value)) return `[${value.map(pyDumps).join(", ")}]`;
  if (isDict(value)) return `{${Object.entries(value).map(([key, item]) => `${pyString(key)}: ${pyDumps(item)}`).join(", ")}}`;
  throw new TypeError("pyDumps: unsupported value");
}

/** Python's round(x, 3) for a float: exact, with ties to even. Always returns a Python float. */
export function pyRound3(x: number): number | PyFloat {
  const asFloat = (y: number) => Number.isInteger(y) ? new PyFloat(y) : y;
  if (!Number.isFinite(x) || x === 0) return asFloat(x);
  // x is exactly m × 2^e. Work out x × 1000 as a fraction of whole numbers and round it exactly.
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(x));
  const bits = view.getBigUint64(0);
  const biased = Number((bits >> BigInt(52)) & BigInt(0x7ff));
  const fraction = bits & ((BigInt(1) << BigInt(52)) - BigInt(1));
  const m = biased === 0 ? fraction : fraction | (BigInt(1) << BigInt(52));
  const e = (biased === 0 ? 1 : biased) - 1075;
  if (e >= 0) return asFloat(x); // already a whole number
  const numerator = m * BigInt(1000), denominator = BigInt(1) << BigInt(-e);
  let q = numerator / denominator;
  const twice = (numerator % denominator) * BigInt(2);
  if (twice > denominator || (twice === denominator && q % BigInt(2) === BigInt(1))) q += BigInt(1);
  // q is under 2^63 here and q / 1000 is one correctly rounded division, like Python's string-to-float step.
  const result = Number(q) / 1000;
  return asFloat(x < 0 ? -result : result);
}

/** The characters Python's str.strip() removes (str.isspace()). JavaScript's trim() uses a different set. */
const PY_SPACE = "\t\n\v\f\r\x1c\x1d\x1e\x1f \x85\xa0                　";
export function pyStrip(s: string): string {
  let start = 0, end = s.length;
  while (start < end && PY_SPACE.includes(s[start])) start++;
  while (end > start && PY_SPACE.includes(s[end - 1])) end--;
  return s.slice(start, end);
}

/** Python's == for parsed JSON values (1 == 1.0, deep for lists and dicts). */
export function pyEq(a: unknown, b: unknown): boolean {
  const asNumber = (x: unknown) => typeof x === "boolean" ? Number(x) : isNum(x) ? num(x) : undefined;
  const [na, nb] = [asNumber(a), asNumber(b)];
  if (na !== undefined || nb !== undefined) return na !== undefined && nb !== undefined && na === nb;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => pyEq(item, b[i]));
  if (isDict(a) && isDict(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && pyEq(a[key], b[key]));
  }
  return a === b;
}
