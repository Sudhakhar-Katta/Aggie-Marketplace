import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashSeed, initialState, pairKey, pickPair, seededRandom, selectPair, learn, encode } from '../src/lib/preferences.ts';
import type { Category, Listing } from '../src/lib/domain.ts';

const base: Listing = { id: 'x', ownerId: 'seller', ownerName: 'Seller', title: 'Item', description: '', price: 10, category: 'Seating', condition: 'Good', area: 'Central Davis', dimensions: '', imageUrls: [], status: 'available', hidden: false, reportCount: 0, createdAt: 1 };
const item = (id: string, category: Category, price = 10): Listing => ({ ...base, id, category, price });
// 12 listings across categories: plenty of distinct first pairs.
const inventory: Listing[] = [
  ...['s1', 's2', 's3', 's4'].map((id, i) => item(id, 'Seating', 20 + i * 15)),
  ...['d1', 'd2', 'd3', 'd4'].map((id, i) => item(id, 'Desks & tables', 30 + i * 20)),
  ...['b1', 'b2', 'b3', 'b4'].map((id, i) => item(id, 'Beds', 40 + i * 25)),
];
const keyOf = (pair: [Listing, Listing] | null | undefined) => pair ? pairKey(pair[0].id, pair[1].id) : null;
const first = (uid: string) => pickPair(inventory, initialState(), { uid, round: 0, allowCrossCategory: true });

test('seeded random is deterministic per seed and differs across seeds', () => {
  const a = seededRandom(hashSeed('alice:0')), b = seededRandom(hashSeed('alice:0')), c = seededRandom(hashSeed('bob:0'));
  const seqA = [a(), a(), a()], seqB = [b(), b(), b()], seqC = [c(), c(), c()];
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  assert.ok(seqA.every(n => n >= 0 && n < 1));
  assert.notEqual(hashSeed('alice:0'), hashSeed('alice:1'));
});

test('two users get different first pairs', () => {
  assert.notEqual(first('student-alice')!.key, first('student-bob')!.key);
  // Across many users the first pair is genuinely spread, not one shared default.
  const firsts = new Set(Array.from({ length: 30 }, (_, i) => first(`user-${i}`)!.key));
  assert.ok(firsts.size >= 8, `only ${firsts.size} distinct first pairs`);
});

test('one user\'s sequence is reproducible', () => {
  const run = (uid: string) => {
    const seen = new Map<string, number>(); const keys: string[] = [];
    for (let round = 0; round < 8; round++) {
      const pick = pickPair(inventory, initialState(), { uid, round, seen, allowCrossCategory: true })!;
      keys.push(`${pick.pair[0].id}/${pick.pair[1].id}`); seen.set(pick.key, round);
    }
    return keys;
  };
  assert.deepEqual(run('student-alice'), run('student-alice'));
  assert.notDeepEqual(run('student-alice'), run('student-bob'));
});

test('unseen same-category pairs come first', () => {
  for (let round = 0; round < 6; round++) {
    const pick = pickPair(inventory, initialState(), { uid: 'u', round, allowCrossCategory: true })!;
    assert.equal(pick.pair[0].category, pick.pair[1].category);
    assert.equal(pick.repeat, false); assert.equal(pick.crossCategory, false);
  }
});

test('cross-category fallback only with allowCrossCategory', () => {
  const items = [item('chair', 'Seating'), item('desk', 'Desks & tables'), item('lamp', 'Lighting')];
  assert.equal(pickPair(items, initialState(), { uid: 'u' }), null);
  const pick = pickPair(items, initialState(), { uid: 'u', allowCrossCategory: true })!;
  assert.ok(pick); assert.equal(pick.crossCategory, true); assert.equal(pick.repeat, false);
  assert.notEqual(pick.pair[0].category, pick.pair[1].category);
  // Same-category still wins when one exists alongside cross-category options.
  const mixed = [...items, item('chair-2', 'Seating')];
  for (let round = 0; round < 6; round++) assert.equal(pickPair(mixed, initialState(), { uid: `u${round}`, round, allowCrossCategory: true })!.key, pairKey('chair', 'chair-2'));
});

test('repeat fallback returns the pair answered longest ago', () => {
  const items = [item('a', 'Seating'), item('b', 'Seating'), item('c', 'Seating')];
  // All three pairs answered; b/c longest ago.
  const seen = new Map([[pairKey('a', 'b'), 300], [pairKey('b', 'c'), 100], [pairKey('a', 'c'), 200]]);
  const pick = pickPair(items, initialState(), { uid: 'u', round: 5, seen, allowCrossCategory: true })!;
  assert.equal(pick.repeat, true); assert.equal(pick.key, pairKey('b', 'c'));
  // A Set counts insertion order as answer order (oldest first).
  const ordered = new Set([pairKey('a', 'c'), pairKey('a', 'b'), pairKey('b', 'c')]);
  assert.equal(pickPair(items, initialState(), { uid: 'u', seen: ordered })!.key, pairKey('a', 'c'));
  // Unseen pairs always beat repeats.
  assert.equal(pickPair(items, initialState(), { uid: 'u', seen: new Map([[pairKey('a', 'b'), 1], [pairKey('a', 'c'), 2]]) })!.key, pairKey('b', 'c'));
});

test('never a dead end: null only with fewer than two eligible listings', () => {
  assert.equal(pickPair([], initialState(), { uid: 'u', allowCrossCategory: true }), null);
  assert.equal(pickPair([item('only', 'Beds')], initialState(), { uid: 'u', allowCrossCategory: true }), null);
  // Duplicate ids count once.
  assert.equal(pickPair([item('only', 'Beds'), item('only', 'Beds')], initialState(), { uid: 'u', allowCrossCategory: true }), null);
  // Exactly two (even different categories, already answered and on screen) still yields a pair.
  const two = [item('p', 'Beds'), item('q', 'Lighting')], key = pairKey('p', 'q');
  const pick = pickPair(two, initialState(), { uid: 'u', seen: new Set([key]), exclude: key, allowCrossCategory: true })!;
  assert.equal(pick.key, key); assert.equal(pick.repeat, true);
  // After every pair in a big inventory is answered, picks keep coming.
  const seen = new Map<string, number>();
  for (let round = 0; round < 80; round++) {
    const next = pickPair(inventory, initialState(), { uid: 'u', round, seen, allowCrossCategory: true });
    assert.ok(next, `dead end at round ${round}`); seen.set(next.key, round);
  }
});

test('"load another" never returns the pair on screen when 2+ pairs exist', () => {
  const states = [initialState(), learn(initialState(), encode(inventory[0]), encode(inventory[1]), 'selectedA')];
  for (const state of states) for (let round = 0; round < 9; round++) for (const uid of ['a', 'b', 'c']) {
    const current = pickPair(inventory, state, { uid, round, allowCrossCategory: true })!;
    const another = pickPair(inventory, state, { uid, round, exclude: current.key, allowCrossCategory: true })!;
    assert.notEqual(another.key, current.key);
  }
  // Also when everything has been seen and the on-screen pair is the oldest repeat.
  const items = [item('a', 'Seating'), item('b', 'Seating'), item('c', 'Seating')];
  const seen = new Map([[pairKey('a', 'b'), 1], [pairKey('b', 'c'), 2], [pairKey('a', 'c'), 3]]);
  const another = pickPair(items, initialState(), { uid: 'u', seen, exclude: pairKey('a', 'b'), allowCrossCategory: true })!;
  assert.equal(another.key, pairKey('b', 'c')); assert.equal(another.repeat, true);
  // Three items in three categories: 3 cross-category pairs, never the excluded one.
  const spread = [item('x', 'Seating'), item('y', 'Beds'), item('z', 'Lighting')];
  for (const exclude of [pairKey('x', 'y'), pairKey('y', 'z'), pairKey('x', 'z')]) assert.notEqual(pickPair(spread, initialState(), { uid: 'u', exclude, allowCrossCategory: true })!.key, exclude);
});

test('selectPair wrapper keeps its positional form', () => {
  const items = [item('a', 'Seating'), item('b', 'Seating')];
  assert.equal(keyOf(selectPair(items, initialState(), new Set(), 0)), pairKey('a', 'b'));
  assert.equal(selectPair(items, initialState(), new Set(), 0, () => 0)![0].id, 'a');
  assert.equal(selectPair(items, initialState(), new Set(), 0, () => 0.9)![0].id, 'b');
});
