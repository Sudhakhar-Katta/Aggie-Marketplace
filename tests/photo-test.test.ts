import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categories } from '../src/lib/domain.ts';
import { estimate, itemProblems, score } from '../scripts/lib/photo-test.mjs';

const real = categories.slice(1);
const item = { id: 'item-01', category: 'Seating', rating: 'Good', photos: ['a.jpg'] };
const rows = (count: number, rating: string, claudeRating: string | null, claudeCategory = 'Seating') => Array.from({ length: count }, () => ({ rating, claudeRating, category: 'Seating', claudeCategory }));

test('items need a unique id, a real category, an allowed rating and 1-4 photos that exist', () => {
  assert.deepEqual(itemProblems([item, { ...item, id: 'item-02', rating: 'worse-than-fair' }], real, () => true), []);
  assert.equal(itemProblems([], real, () => true).length, 1);
  assert.match(itemProblems([item, item], real, () => true)[0], /more than once/);
  for (const [change, problem] of [[{ id: '' }, /needs an id/], [{ category: 'All furniture' }, /category must be/], [{ rating: 'Poor' }, /rating must be/], [{ rating: 'cannot-tell' }, /rating must be/], [{ photos: [] }, /1-4 photos/], [{ photos: ['1', '2', '3', '4', '5'] }, /1-4 photos/]] as const) {
    assert.match(itemProblems([{ ...item, ...change }], real, () => true).join(), problem);
  }
  assert.match(itemProblems([item], real, () => false)[0], /can't find photo a\.jpg/);
});

test('scores count each outcome, and worse than Fair rated as Fair is too high', () => {
  const { total, byRating } = score([...rows(1, 'Good', 'Good'), ...rows(1, 'worse-than-fair', 'Fair'), ...rows(1, 'Like new', 'Good'), ...rows(1, 'Fair', 'cannot-tell'), ...rows(1, 'Fair', null)]);
  assert.deepEqual(total, { items: 5, match: 1, tooHigh: 1, tooLow: 1, cannotTell: 1, failed: 1 });
  assert.equal(byRating['worse-than-fair'].tooHigh, 1);
  assert.deepEqual([byRating.Fair.cannotTell, byRating.Fair.failed], [1, 1]);
});

test('the condition pass mark is exactly 40 items, at least 32 matches and at most 2 too high', () => {
  const passes = (match: number, tooHigh: number, other: number) => score([...rows(match, 'Good', 'Good'), ...rows(tooHigh, 'Good', 'Like new'), ...rows(other, 'Good', 'Fair')]).conditionPassed;
  assert.equal(passes(32, 2, 6), true);
  assert.equal(passes(31, 2, 7), false);
  assert.equal(passes(37, 3, 0), false);
  assert.equal(passes(39, 0, 0), false); // Practice runs can't pass, however good they look.
  assert.equal(passes(41, 0, 0), false);
  // "Can't tell" and failed calls don't count as matches.
  assert.equal(score([...rows(31, 'Good', 'Good'), ...rows(5, 'Good', 'cannot-tell'), ...rows(4, 'Good', null)]).conditionPassed, false);
});

test('the category pass mark is at least 38 of 40', () => {
  assert.equal(score([...rows(38, 'Good', 'Good'), ...rows(2, 'Good', 'Good', 'Beds')]).categoriesPassed, true);
  assert.equal(score([...rows(37, 'Good', 'Good'), ...rows(3, 'Good', 'Good', 'Beds')]).categoriesPassed, false);
});

test("the estimate matches the plan's cost for 40 items with 4 photos", () => {
  const items = Array.from({ length: 40 }, () => ({ photos: ['1', '2', '3', '4'] }));
  const opus = estimate(items, 'claude-opus-5-5');
  assert.equal(opus.calls, 40);
  assert.equal((opus.about / 40).toFixed(3), '0.064');
  assert.ok(opus.most > opus.about);
  const all = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].reduce((sum, model) => sum + estimate(items, model).about, 0);
  assert.ok(all > 3 && all < 7);
});
