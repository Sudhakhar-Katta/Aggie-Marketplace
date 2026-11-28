import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canCompare, comparisonConstraints, eligible, encode, initialState, learn, predict, recommend, selectPair, pairKey, noConstraints, constraints, validateState } from '../src/lib/preferences.ts';
import { defaultFilters, filterListings } from '../src/lib/domain.ts';
import type { Listing } from '../src/lib/domain.ts';
import { ComparisonService } from '../src/lib/comparison-service.ts';
const a: Listing = { id: 'a', ownerId: 'seller', ownerName: 'Seller', title: 'Desk', description: '', price: 10, category: 'Desks & tables', condition: 'Good', area: 'Central Davis', dimensions: '', imageUrls: [], status: 'available', hidden: false, reportCount: 0, createdAt: 1 };
const b: Listing = { ...a, id: 'b', price: 400, category: 'Seating', condition: 'Like new' };

test('catalog and comparison ranking apply the same shopping filters', () => {
  const items = [a, b, { ...a, id: 'same-category', price: 15 }];
  for (const selected of [defaultFilters, { ...defaultFilters, minPrice: 12, maxPrice: 100 }, { ...defaultFilters, condition: 'Good', area: 'Central Davis' }, { ...defaultFilters, category: 'Seating' }, { ...defaultFilters, maxPrice: 0 }]) {
    const catalog = filterListings(items, selected).map(item => item.id).sort();
    const personalized = recommend(items, 'buyer', comparisonConstraints(selected), initialState()).map(item => item.id).sort();
    assert.deepEqual(personalized, catalog);
  }
});

test('discovery minimum and multi-condition filters constrain ranking without changing feature vectors', () => {
  const before = encode(a);
  assert.deepEqual(recommend([a, b], 'buyer', constraints({ minPrice: 20, conditions: ['Good', 'Like new'] }), initialState()).map(i => i.id), ['b']);
  assert.deepEqual(recommend([a, b], 'buyer', constraints({ conditions: ['Good'] }), initialState()).map(i => i.id), ['a']);
  assert.deepEqual(recommend([a, b], 'buyer', constraints({ minPrice: 500 }), initialState()), []);
  assert.deepEqual(encode(a), before);
  assert.throws(() => constraints({ minPrice: 20, maxPrice: 10 }));
  assert.throws(() => constraints({ minPrice: -1 }));
  assert.throws(() => constraints({ minPrice: NaN }));
  assert.throws(() => constraints({ conditions: ['Excellent'] }));
  assert.throws(() => constraints({ conditions: 'Good' }));
  assert.deepEqual(constraints(noConstraints), noConstraints);
});
test('deterministic bounded features, unknowns and invalid values', () => {
  assert.deepEqual(encode(a), encode(a)); assert.equal(encode(a).length, 13);
  assert.equal(encode({ ...a, category: 'unknown' as Listing['category'] })[8], 1);
  assert.equal(encode({ ...a, price: undefined as unknown as number })[2], 1);
  for (const price of [NaN, Infinity, -1]) assert.throws(() => encode({ ...a, price }));
  assert.throws(() => predict(initialState(), [], encode(a)));
  assert.throws(() => validateState({ ...initialState(), featureSchemaVersion: 2 }));
  assert.throws(() => validateState({ ...initialState(), weights: Array(13).fill(NaN) }));
  assert.throws(() => constraints({ maxPrice: Infinity }));
});
test('independent students learn opposite rankings and skip does not train', () => {
  const original = initialState(), x = encode(a), y = encode(b);
  assert.equal(predict(original, x, x), .5);
  const alice = learn(original, x, y, 'selectedA'), bob = learn(original, x, y, 'selectedB');
  assert.ok(predict(alice, x, y) > .5); assert.ok(predict(bob, x, y) < .5);
  assert.deepEqual(original, initialState()); assert.deepEqual(learn(alice, x, y, 'skip'), alice);
  assert.equal(recommend([a, b], 'alice', noConstraints, alice)[0].id, 'a');
  assert.equal(recommend([a, b], 'bob', noConstraints, bob)[0].id, 'b');
  let state = original; for (let i = 0; i < 10000; i++) state = learn(state, x, y, 'selectedA');
  assert.ok(state.weights.every(Number.isFinite));
});
test('hard eligibility, sparse inventory, cold diversity, reverse dedupe and orientation', () => {
  const items = [a, b, { ...a, id: 'sold', status: 'sold' as const }, { ...a, id: 'own', ownerId: 'alice' }];
  assert.deepEqual(recommend(items, 'alice', { ...noConstraints, maxPrice: 30 }, initialState()).map(i => i.id), ['a']);
  assert.deepEqual(recommend(items, 'alice', { ...noConstraints, area: 'North Davis' }, initialState()), []);
  assert.deepEqual(recommend(items, 'alice', { ...noConstraints, category: 'Seating' }, initialState()).map(i => i.id), ['b']);
  assert.equal(selectPair([], initialState(), new Set(), 0), null);
  assert.equal(selectPair([a], initialState(), new Set(), 0), null);
  assert.equal(pairKey('a','b'), pairKey('b','a'));
  assert.equal(selectPair([a,b], initialState(), new Set([pairKey('b','a')]), 0), null);
  const sameCategory = { ...b, category: a.category };
  assert.equal(selectPair([a,sameCategory], initialState(), new Set(), 0, () => 0)![0].id, 'a');
  assert.equal(selectPair([a,sameCategory], initialState(), new Set(), 0, () => 1)![0].id, 'b');
  assert.equal(new Set(recommend([a, { ...a, id:'c' }, b], 'alice', noConstraints, initialState()).slice(0,2).map(i => i.category)).size, 2);
});

test('every comparison strategy pairs the same category unless cross-category is explicitly allowed', () => {
  const items = [a, b, { ...a, id: 'desk-2', price: 80 }, { ...b, id: 'seat-2', price: 25 }, { ...a, id: 'lamp', category: 'Lighting' as const }];
  for (const state of [initialState(), learn(initialState(), encode(a), encode(b), 'selectedA')]) {
    for (let round = 0; round < 12; round++) {
      const seen = new Set<string>();
      for (let i = 0; i < 2; i++) {
        const pair = selectPair(items, state, seen, round, () => i % 2);
        assert.ok(pair);
        assert.equal(pair[0].category, pair[1].category);
        assert.notEqual(pair[0].id, pair[1].id);
        seen.add(pairKey(pair[1].id, pair[0].id));
      }
      // Unseen same-category pairs are exhausted: the oldest pair repeats instead of a dead end (still same category).
      const repeat = selectPair(items, state, seen, round);
      assert.ok(repeat); assert.equal(repeat[0].category, repeat[1].category);
      // Without allowCrossCategory, three different categories still yield no pair.
      assert.equal(selectPair([a, b, items[4]], state, new Set(), round), null);
    }
  }
  assert.equal(canCompare(a, a), false);
  assert.equal(canCompare(a, b), false);
  const unknown = { ...a, category: 'Unknown' as Listing['category'] };
  assert.equal(canCompare(unknown, { ...unknown, id: 'unknown-2' }), false);
});

test('server rejects legacy or edited cross-category pairs before any preference writes', async () => {
  const reference = (path: string): object => ({ path, id: path.split('/').at(-1), collection: (name: string) => reference(`${path}/${name}`), doc: (id: string) => reference(`${path}/${id}`) });
  const records: Record<string, object> = {
    'userPreferences/student/issues/old-pair': { listingAId: a.id, listingBId: b.id, constraints: noConstraints, expiresAt: Date.now() + 60000, consumed: false },
    [`listings/${a.id}`]: a, [`listings/${b.id}`]: b,
  };
  const db = {
    collection: reference,
    runTransaction: async (work: (transaction: object) => Promise<unknown>) => work({
      get: async ({ path, id }: { path: string; id: string }) => ({ id, exists: !!records[path], data: () => records[path] }),
      set: () => assert.fail('Mismatched pairs must not write preferences'),
      update: () => assert.fail('Mismatched pairs must not consume an issue'),
      create: () => assert.fail('Mismatched pairs must not create receipts'),
    }),
  } as unknown as ConstructorParameters<typeof ComparisonService>[0];
  for (const choice of ['selectedA', 'selectedB', 'skip']) {
    await assert.rejects(new ComparisonService(db).submit('student', { comparisonId: 'old-pair', idempotencyKey: 'choice', choice }), /same category/);
  }
});
test('reported (hidden) listings are never recommended or compared', () => {
  assert.equal(eligible({ ...a, hidden: true }, 'alice', noConstraints), false);
  assert.equal(eligible(a, 'alice', noConstraints), true);
});
