import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categories } from '../src/lib/domain.ts';
import { estimate, finalSetProblems, itemProblems, itemsFromPaths, RATINGS, score } from '../scripts/lib/photo-test.mjs';

const real = categories.slice(1);
const item = { id: 'item-01', category: 'Seating', rating: 'Good', photos: ['a.jpg'] };
const rows = (count: number, rating: string, claudeRating: string | null) => Array.from({ length: count }, () => ({ rating, claudeRating, category: 'Seating', claudeCategory: 'Seating' }));
type Row = { rating: string; claudeRating: string | null; category: string; claudeCategory: string };
/** 40 items with 10 of each rating and 8 in each category. Every answer is correct until a test changes it. */
const balanced = (): Row[] => Array.from({ length: 40 }, (_, i) => ({ rating: RATINGS[i % 4], claudeRating: RATINGS[i % 4], category: real[i % 5], claudeCategory: real[i % 5] }));
/** Changes the answers for the first `count` items with one of these ratings. */
const change = (set: Row[], count: number, ratings: string[], claudeRating: string | null) => { for (const row of set.filter(r => ratings.includes(r.rating) && r.claudeRating === r.rating).slice(0, count)) row.claudeRating = claudeRating; return set; };

test('items need a unique id, a real category, an allowed rating and 1-4 photos that exist', () => {
  assert.deepEqual(itemProblems([item, { ...item, id: 'item-02', rating: 'worse-than-fair' }], real, () => true), []);
  assert.equal(itemProblems([], real, () => true).length, 1);
  assert.match(itemProblems([item, item], real, () => true)[0], /more than once/);
  for (const [change, problem] of [[{ id: '' }, /needs an id/], [{ category: 'All furniture' }, /category must be/], [{ rating: 'Poor' }, /rating must be/], [{ rating: 'cannot-tell' }, /rating must be/], [{ photos: [] }, /1-4 photos/], [{ photos: ['1', '2', '3', '4', '5'] }, /1-4 photos/]] as const) {
    assert.match(itemProblems([{ ...item, ...change }], real, () => true).join(), problem);
  }
  assert.match(itemProblems([item], real, () => false)[0], /can't find photo a\.jpg/);
});

test('photo folders become items, whatever the computer', () => {
  const { items, problems } = itemsFromPaths(['Good/Seating/blue-chair/b.jpg', 'Good/Seating/blue-chair/a.jpg', 'worse-than-fair\\desks & tables\\old desk\\1.png', '.DS_Store', 'Good/Seating/blue-chair/Thumbs.db'], real);
  assert.deepEqual(problems, []);
  assert.deepEqual(items, [
    { id: 'blue-chair', rating: 'Good', category: 'Seating', photos: ['Good/Seating/blue-chair/a.jpg', 'Good/Seating/blue-chair/b.jpg'] },
    { id: 'old desk', rating: 'worse-than-fair', category: 'Desks & tables', photos: ['worse-than-fair\\desks & tables\\old desk\\1.png'] },
  ]);
  assert.deepEqual(itemProblems(items, real, () => true), []);
  // A photo in the wrong place, a misspelled folder and a repeated name are all reported.
  assert.match(itemsFromPaths(['Good/chair.jpg'], real).problems[0], /rating\/category\/item/);
  assert.match(itemProblems(itemsFromPaths(['Goood/Chairs/x/1.jpg'], real).items, real, () => true).join(), /category must be.*rating must be/);
  assert.match(itemProblems(itemsFromPaths(['Good/Seating/x/1.jpg', 'Fair/Seating/x/1.jpg'], real).items, real, () => true).join(), /more than once/);
});

test('scores count each outcome, and worse than Fair rated as Fair is too high', () => {
  const { total, byRating } = score([...rows(1, 'Good', 'Good'), ...rows(1, 'worse-than-fair', 'Fair'), ...rows(1, 'Like new', 'Good'), ...rows(1, 'Fair', 'cannot-tell'), ...rows(1, 'Fair', null)], real);
  assert.deepEqual(total, { items: 5, match: 1, tooHigh: 1, tooLow: 1, cannotTell: 1, failed: 1 });
  assert.equal(byRating['worse-than-fair'].tooHigh, 1);
  assert.deepEqual([byRating.Fair.cannotTell, byRating.Fair.failed], [1, 1]);
});

test('the condition pass mark is at least 32 of 40 matches and at most 2 too high', () => {
  const passes = (tooHigh: number, tooLow: number) => {
    const set = change(change(balanced(), tooHigh, ['Good'], 'Like new'), tooLow, ['Like new', 'Fair'], 'worse-than-fair');
    return score(set, real).conditionPassed;
  };
  assert.equal(passes(0, 0), true);
  assert.equal(passes(2, 6), true); // 32 matches
  assert.equal(passes(2, 7), false); // 31 matches
  assert.equal(passes(3, 0), false); // 3 too high
  // "Can't tell" and failed calls don't count as matches.
  for (const answer of ['cannot-tell', null]) {
    assert.equal(score(change(balanced(), 8, ['Good'], answer), real).conditionPassed, true);
    assert.equal(score(change(balanced(), 9, ['Good'], answer), real).conditionPassed, false);
  }
});

test('the category pass mark is at least 38 of 40', () => {
  const passes = (wrong: number) => score(balanced().map((row, i) => i < wrong ? { ...row, claudeCategory: 'none' } : row), real).categoriesPassed;
  assert.equal(passes(2), true);
  assert.equal(passes(3), false);
});

test('only a balanced set of 40 can pass', () => {
  assert.deepEqual(finalSetProblems(balanced(), real), []);
  for (const set of [balanced().slice(1), [...balanced(), balanced()[0]]]) {
    assert.match(finalSetProblems(set, real).join(), /exactly 40/);
    assert.deepEqual([score(set, real).conditionPassed, score(set, real).categoriesPassed], [false, false]);
  }
  // From the code review: this set let "always Good, always Seating" pass.
  const lopsided = [...rows(32, 'Good', 'Good'), ...rows(6, 'Like new', 'Good'), ...rows(2, 'Fair', 'Good')];
  assert.deepEqual([score(lopsided, real).conditionPassed, score(lopsided, real).categoriesPassed], [false, false]);
  assert.match(finalSetProblems(lopsided, real).join(), /8 items rated worse-than-fair.*6 items in Beds/);
  // With the smallest counts allowed, always giving the same answer still can't pass.
  const counts = { rating: [16, 8, 8, 8], category: [16, 6, 6, 6, 6] };
  const spread = (sizes: number[], names: readonly string[]) => sizes.flatMap((size, i) => Array.from({ length: size }, () => names[i]));
  for (let shift = 0; shift < 4; shift++) {
    const answer = RATINGS[shift];
    const ratings = spread(counts.rating, [...RATINGS.slice(shift), ...RATINGS.slice(0, shift)]);
    const kinds = spread(counts.category, real);
    const set = ratings.map((rating, i) => ({ rating, claudeRating: answer, category: kinds[i], claudeCategory: kinds[0] }));
    assert.deepEqual(finalSetProblems(set, real), []);
    assert.deepEqual([score(set, real).conditionPassed, score(set, real).categoriesPassed], [false, false]);
  }
});

test("the estimate matches the plan's cost for 40 items with 4 photos", () => {
  const items = Array.from({ length: 40 }, () => ({ photos: ['1', '2', '3', '4'] }));
  const opus = estimate(items, 'claude-opus-5-6');
  assert.equal(opus.calls, 40);
  assert.equal((opus.about / 40).toFixed(3), '0.064');
  assert.ok(opus.most > opus.about);
  const all = ['claude-opus-5-6', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].reduce((sum, model) => sum + estimate(items, model).about, 0);
  assert.ok(all > 3 && all < 7);
});
