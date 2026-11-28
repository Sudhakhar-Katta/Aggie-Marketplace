import { categories, conditions, areas, filterPriceError, matchesShoppingFilters, type Listing, type ShoppingFilters } from './domain.ts';

export const FEATURE_SCHEMA = 1;
export const FEATURE_COUNT = 13;
export interface PreferenceState { featureSchemaVersion: number; modelVersion: number; interactionCount: number; weights: number[] }
export interface Constraints extends Omit<ShoppingFilters, 'condition'> { conditions?: string[] }
export const noConstraints: Constraints = { maxPrice: null, category: 'All furniture', area: '' };
export function comparisonConstraints(filters: ShoppingFilters): Constraints {
  return constraints({ maxPrice: filters.maxPrice, category: filters.category, area: filters.area, ...(filters.minPrice != null ? { minPrice: filters.minPrice } : {}), ...(filters.condition ? { conditions: [filters.condition] } : {}) });
}
export type Choice = 'selectedA' | 'selectedB' | 'skip';
export function constraints(value: unknown): Constraints {
  const v = (value ?? {}) as Partial<Constraints>;
  const result = { ...noConstraints, ...v };
  if (filterPriceError(result) || !categories.some(c => c === result.category) || (result.area !== '' && !areas.some(a => a === result.area))) throw new Error('Invalid shopping filters.');
  if (result.conditions !== undefined && (!Array.isArray(result.conditions) || result.conditions.some(c => !conditions.some(condition => condition === c)))) throw new Error('Invalid condition filters.');
  return { maxPrice: result.maxPrice, category: result.category, area: result.area, ...(result.minPrice != null ? { minPrice: result.minPrice } : {}), ...(result.conditions ? { conditions: result.conditions } : {}) };
}
export function encode(item: Listing): number[] {
  const price = item.price as number | undefined;
  if (price !== undefined && (!Number.isFinite(price) || price < 0 || price > 10000)) throw new Error('Invalid listing price.');
  const cats = categories.slice(1) as readonly string[];
  const conds = conditions as readonly string[];
  return [price === undefined ? 0 : Math.min(price / 1000, 1), Number(price === 0), Number(price === undefined),
    ...cats.map(c => Number(item.category === c)), Number(!cats.includes(item.category)),
    ...conds.map(c => Number(item.condition === c)), Number(!conds.includes(item.condition))];
}
export function initialState(): PreferenceState { return { featureSchemaVersion: FEATURE_SCHEMA, modelVersion: 0, interactionCount: 0, weights: Array(FEATURE_COUNT).fill(0) }; }
function vector(x: number[]) { if (x.length !== FEATURE_COUNT || x.some(n => !Number.isFinite(n) || Math.abs(n) > 8)) throw new Error('Invalid feature or weight vector.'); }
export function validateState(s: PreferenceState) { if (s.featureSchemaVersion !== FEATURE_SCHEMA) throw new Error('Preference schema changed; an explicit migration is required.'); vector(s.weights); if (!Number.isSafeInteger(s.interactionCount) || s.interactionCount < 0 || !Number.isSafeInteger(s.modelVersion) || s.modelVersion < 0) throw new Error('Invalid model counters.'); return s; }
export function dot(a: number[], b: number[]) { vector(a); vector(b); return a.reduce((sum, n, i) => sum + n * b[i], 0); }
export function predict(s: PreferenceState, a: number[], b: number[]) { validateState(s); vector(a); vector(b); const logit = Math.max(-40, Math.min(40, dot(s.weights, a.map((n, i) => n - b[i])))); return 1 / (1 + Math.exp(-logit)); }
export function learn(s: PreferenceState, a: number[], b: number[], choice: Choice): PreferenceState {
  validateState(s); const p = predict(s, a, b);
  if (choice === 'skip') return { ...s, weights: [...s.weights] };
  if (choice !== 'selectedA' && choice !== 'selectedB') throw new Error('Invalid choice.');
  const y = Number(choice === 'selectedA');
  return { featureSchemaVersion: FEATURE_SCHEMA, modelVersion: s.modelVersion + 1, interactionCount: s.interactionCount + 1,
    weights: s.weights.map((w, i) => Math.max(-8, Math.min(8, w + .15 * ((y - p) * (a[i] - b[i]) - .01 * w)))) };
}
export function eligible(item: Listing, uid: string, c: Constraints) { return matchesShoppingFilters(item, { ...c, condition: '' }) && item.ownerId !== uid && Number.isFinite(item.price) && item.price >= 0 && item.price <= 10000 && (!c.conditions?.length || c.conditions.includes(item.condition)); }
export function recommend(items: Listing[], uid: string, c: Constraints, state: PreferenceState): Listing[] {
  validateState(state);
  const filtered = items.filter(i => eligible(i, uid, c));
  if (state.interactionCount) return filtered.sort((a, b) => dot(state.weights, encode(b)) - dot(state.weights, encode(a)) || b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  const groups = categories.slice(1).map(cat => filtered.filter(i => i.category === cat).sort((a, b) => a.price - b.price || a.id.localeCompare(b.id)));
  groups.push(filtered.filter(i => !categories.slice(1).includes(i.category)));
  const result: Listing[] = [];
  while (groups.some(g => g.length)) for (const g of groups) { const next = g.shift(); if (next) result.push(next); }
  return result;
}
export function pairKey(a: string, b: string) { return JSON.stringify([a, b].sort()); }
export function canCompare(a: Listing, b: Listing): boolean {
  return a.id !== b.id && a.category === b.category && categories.slice(1).includes(a.category);
}
// ---- Pair selection (selection only; the model above is untouched) ----

/** 32-bit FNV-1a string hash. Pure JS so it runs in the browser, on the server and in tests. */
export function hashSeed(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) { h ^= value.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
/** Deterministic PRNG (mulberry32) in [0, 1). The same seed always yields the same sequence. */
export function seededRandom(seed: number): () => number {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
/** Seed for one user's round: hash(uid + round), so each user gets their own reproducible order. */
export const pairSeed = (uid: string, round: number) => hashSeed(`${uid}:${round}`);

export interface PairOptions {
  /** Whose sequence this is; with `round` it seeds the order (seed = hash(uid + round)). */
  uid?: string;
  /** Number of comparisons answered so far; rotates explore / spread / most-uncertain. */
  round?: number;
  /** Pairs already shown or answered. A Map gives the answer time (oldest repeats first); a Set uses insertion order. */
  seen?: Set<string> | Map<string, number>;
  /** pairKey of the pair on screen: never returned again while another pair exists. */
  exclude?: string | null;
  /** Allow pairs from different categories once same-category pairs run out. Off unless asked for. */
  allowCrossCategory?: boolean;
  /** Override the seeded generator (tests). */
  random?: () => number;
}
export interface PairPick { pair: [Listing, Listing]; key: string; /** Shown before; the UI says "You've seen this pair before". */ repeat: boolean; crossCategory: boolean }

/** Category rule for a pair: same real category, or (when allowed) any two distinct listings. */
export function pairAllowed(a: Listing, b: Listing, allowCrossCategory = false): boolean {
  return a.id !== b.id && (canCompare(a, b) || allowCrossCategory);
}

/**
 * Picks the next comparison. Order of fallbacks:
 *   1. an unseen same-category pair;
 *   2. an unseen cross-category pair (only with `allowCrossCategory`);
 *   3. the allowed pair answered longest ago (`repeat: true`).
 * `exclude` is skipped while any other allowed pair exists. Returns null only when no allowed pair exists
 * at all (with `allowCrossCategory`, that means fewer than two listings).
 */
export function pickPair(items: Listing[], state: PreferenceState, options: PairOptions = {}): PairPick | null {
  const { uid = '', round = 0, exclude = null, allowCrossCategory = false } = options;
  const random = options.random ?? seededRandom(pairSeed(uid, round));
  const seen: Map<string, number> = options.seen instanceof Map ? options.seen : new Map([...(options.seen ?? [])].map((key, index) => [key, index]));
  const unique = [...new Map(items.map(item => [item.id, item])).values()];
  const fresh: { same: [Listing, Listing][]; cross: [Listing, Listing][] } = { same: [], cross: [] };
  const repeats: { pair: [Listing, Listing]; at: number }[] = [];
  let excluded: [Listing, Listing] | null = null;
  for (let i = 0; i < unique.length; i++) for (let j = i + 1; j < unique.length; j++) {
    const a = unique[i], b = unique[j];
    if (!pairAllowed(a, b, allowCrossCategory)) continue;
    const key = pairKey(a.id, b.id);
    if (key === exclude) { excluded = [a, b]; continue; }
    if (seen.has(key)) repeats.push({ pair: [a, b], at: seen.get(key)! });
    else (canCompare(a, b) ? fresh.same : fresh.cross).push([a, b]);
  }
  const rank = (pairs: [Listing, Listing][]) => {
    // Round 0 of each cycle: a per-user seeded shuffle. Then spread (price gap + jitter), then most uncertain.
    const scored = pairs.map(([a, b]) => ({ pair: [a, b] as [Listing, Listing], utility: round % 3 === 0 ? random() : round % 3 === 1 ? Math.abs(a.price - b.price) / 10000 + random() * .1 : -Math.abs(predict(state, encode(a), encode(b)) - .5) }));
    scored.sort((x, y) => y.utility - x.utility);
    return scored[0]?.pair;
  };
  let pair = rank(fresh.same) ?? rank(fresh.cross), repeat = false;
  if (!pair && repeats.length) { repeats.sort((x, y) => x.at - y.at); pair = repeats[0].pair; repeat = true; }
  // Only the on-screen pair is left (e.g. exactly two listings): show it again rather than a dead end.
  if (!pair && excluded) { pair = excluded; repeat = true; }
  if (!pair) return null;
  const oriented: [Listing, Listing] = random() < .5 ? pair : [pair[1], pair[0]];
  return { pair: oriented, key: pairKey(pair[0].id, pair[1].id), repeat, crossCategory: !canCompare(pair[0], pair[1]) };
}

/** Back-compatible wrapper: positional seen/round/random, returns just the pair. */
export function selectPair(items: Listing[], state: PreferenceState, seen: Set<string> | Map<string, number>, round: number, random?: () => number, options: Omit<PairOptions, 'seen' | 'round' | 'random'> = {}): [Listing, Listing] | null {
  return pickPair(items, state, { ...options, seen, round, random })?.pair ?? null;
}
