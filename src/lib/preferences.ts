import { categories, conditions, areas, type Listing } from './domain.ts';

export const FEATURE_SCHEMA = 1;
export const FEATURE_COUNT = 13;
export interface PreferenceState { featureSchemaVersion: number; modelVersion: number; interactionCount: number; weights: number[] }
export interface Constraints { maxPrice: number | null; category: string; area: string; minPrice?: number | null; conditions?: string[] }
export const noConstraints: Constraints = { maxPrice: null, category: 'All furniture', area: '' };
export type Choice = 'selectedA' | 'selectedB' | 'skip';
export function constraints(value: unknown): Constraints {
  const v = (value ?? {}) as Partial<Constraints>;
  const result = { ...noConstraints, ...v };
  if ((result.maxPrice !== null && (!Number.isFinite(result.maxPrice) || result.maxPrice < 0 || result.maxPrice > 10000)) || !categories.some(c => c === result.category) || (result.area !== '' && !areas.some(a => a === result.area))) throw new Error('Invalid shopping filters.');
  if (result.minPrice != null && (!Number.isFinite(result.minPrice) || result.minPrice < 0 || result.minPrice > 10000 || (result.maxPrice !== null && result.minPrice > result.maxPrice))) throw new Error('Invalid price range.');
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
export function eligible(item: Listing, uid: string, c: Constraints) { return item.status === 'available' && item.ownerId !== uid && Number.isFinite(item.price) && item.price >= 0 && item.price <= 10000 && (c.minPrice == null || item.price >= c.minPrice) && (!c.conditions?.length || c.conditions.includes(item.condition)) && (c.maxPrice === null || item.price <= c.maxPrice) && (c.category === 'All furniture' || item.category === c.category) && (!c.area || item.area === c.area); }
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
export function selectPair(items: Listing[], state: PreferenceState, seen: Set<string>, round: number, random = Math.random): [Listing, Listing] | null {
  const candidates: { pair: [Listing, Listing]; utility: number }[] = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j]; if (!canCompare(a, b) || seen.has(pairKey(a.id, b.id))) continue;
    const utility = round % 3 === 0 ? -(i + j) : round % 3 === 1 ? Math.abs(a.price - b.price) / 10000 + random() * .1 : -Math.abs(predict(state, encode(a), encode(b)) - .5);
    candidates.push({ pair: [a, b], utility });
  }
  candidates.sort((a, b) => b.utility - a.utility);
  const pair = candidates[0]?.pair;
  return pair ? (random() < .5 ? pair : [pair[1], pair[0]]) : null;
}
