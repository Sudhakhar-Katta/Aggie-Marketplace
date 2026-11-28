import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ComparisonService, evaluateSubmission, pairEligibility, type IssueRecord } from '../src/lib/comparison-service.ts';
import { noConstraints, pairKey } from '../src/lib/preferences.ts';
import type { Listing } from '../src/lib/domain.ts';

const listing = (id: string, category: Listing['category']): Listing => ({ id, ownerId: 'seller', ownerName: 'Seller', title: 'Item', description: '', price: 20, category, condition: 'Good', area: 'Central Davis', dimensions: '', imageUrls: [], status: 'available', hidden: false, reportCount: 0, createdAt: 1 });
const issue = (over: Partial<IssueRecord> = {}): IssueRecord => ({ listingAId: 'a', listingBId: 'b', constraints: noConstraints, expiresAt: 10_000, consumed: false, allowCrossCategory: true, ...over });

test('evaluateSubmission: per-issue consumption, expiry and idempotency', () => {
  const now = 5_000;
  assert.deepEqual(evaluateSubmission({ comparisonId: 'i1', choice: 'selectedA', issue: issue(), now }), { kind: 'proceed' });
  // A fresh issue for a pair answered before is answerable: only the issue's own consumed flag matters.
  assert.deepEqual(evaluateSubmission({ comparisonId: 'i2', choice: 'selectedB', issue: issue({ repeat: true }), now }), { kind: 'proceed' });
  assert.equal(evaluateSubmission({ comparisonId: 'i1', choice: 'selectedA', issue: issue({ consumed: true }), now }).kind, 'reject');
  assert.equal(evaluateSubmission({ comparisonId: 'i1', choice: 'selectedA', issue: issue({ expiresAt: 4_999 }), now }).kind, 'reject');
  assert.equal(evaluateSubmission({ comparisonId: 'i1', choice: 'selectedA', issue: null, now }).kind, 'reject');
  // Same key + same choice replays the receipt even after the issue was consumed.
  assert.deepEqual(evaluateSubmission({ comparisonId: 'i1', choice: 'skip', receipt: { comparisonId: 'i1', choice: 'skip', modelVersion: 7 }, issue: issue({ consumed: true }), now }), { kind: 'duplicate', modelVersion: 7 });
  const reused = evaluateSubmission({ comparisonId: 'i2', choice: 'skip', receipt: { comparisonId: 'i1', choice: 'skip', modelVersion: 7 }, issue: issue(), now });
  assert.equal(reused.kind, 'reject'); assert.match((reused as { message: string }).message, /Idempotency key/);
  assert.equal(evaluateSubmission({ comparisonId: 'i1', choice: 'selectedB', receipt: { comparisonId: 'i1', choice: 'selectedA', modelVersion: 7 }, issue: issue(), now }).kind, 'reject');
});

test('pairEligibility: cross-category pairs must be issued as such and still be eligible', () => {
  const seat = listing('a', 'Seating'), desk = listing('b', 'Desks & tables'), seat2 = listing('c', 'Seating');
  assert.equal(pairEligibility(seat, seat2, 'student', noConstraints, {}), null);
  assert.equal(pairEligibility(seat, desk, 'student', noConstraints, { allowCrossCategory: true }), null);
  assert.match(pairEligibility(seat, desk, 'student', noConstraints, {})!, /same category/);
  assert.match(pairEligibility(seat, { ...desk, status: 'sold' }, 'student', noConstraints, { allowCrossCategory: true })!, /no longer eligible/);
  assert.match(pairEligibility(seat, { ...desk, ownerId: 'student' }, 'student', noConstraints, { allowCrossCategory: true })!, /no longer eligible/);
  assert.match(pairEligibility(seat, desk, 'student', { ...noConstraints, maxPrice: 5 }, { allowCrossCategory: true })!, /no longer eligible/);
  assert.match(pairEligibility(seat, null, 'student', noConstraints, { allowCrossCategory: true })!, /no longer eligible/);
  assert.match(pairEligibility(seat, seat, 'student', noConstraints, { allowCrossCategory: true })!, /no longer eligible/);
});

// Minimal fake Firestore: documents by path, writes recorded.
function fakeDb(records: Record<string, object>) {
  const writes: { op: string; path: string; data?: unknown }[] = [];
  const reference = (path: string): object => ({ path, id: path.split('/').at(-1), collection: (name: string) => reference(`${path}/${name}`), doc: (id: string) => reference(`${path}/${id}`) });
  const db = {
    collection: reference,
    doc: reference,
    runTransaction: async (work: (tx: object) => Promise<unknown>) => work({
      get: async ({ path, id }: { path: string; id: string }) => ({ id, exists: !!records[path], data: () => records[path] }),
      set: ({ path }: { path: string }, data: unknown) => { writes.push({ op: 'set', path, data }); },
      update: ({ path }: { path: string }, data: unknown) => { writes.push({ op: 'update', path, data }); },
      create: ({ path }: { path: string }, data: unknown) => { writes.push({ op: 'create', path, data }); },
    }),
  } as unknown as ConstructorParameters<typeof ComparisonService>[0];
  return { db, writes };
}

test('ComparisonService.submit answers a repeated pair through a new issue id', async () => {
  const a = listing('a', 'Seating'), c = listing('c', 'Seating');
  const pairPath = `userPreferences/student/pairs/${createHash('sha256').update(pairKey('a', 'c')).digest('hex')}`;
  const { db, writes } = fakeDb({
    'userPreferences/student/issues/second-time': { ...issue({ listingAId: 'a', listingBId: 'c', expiresAt: Date.now() + 60_000, repeat: true }) },
    // The pair itself was answered before (old pair-level flag that used to block it).
    [pairPath]: { key: pairKey('a', 'c'), consumed: true, answers: 1, answeredAt: 1 },
    'listings/a': a, 'listings/c': c,
  });
  const result = await new ComparisonService(db).submit('student', { comparisonId: 'second-time', idempotencyKey: 'key-2', choice: 'selectedA' });
  assert.deepEqual(result, { modelVersion: 1, duplicate: false });
  assert.ok(writes.some(w => w.op === 'update' && w.path === 'userPreferences/student/issues/second-time' && (w.data as { consumed: boolean }).consumed === true));
  const pairWrite = writes.find(w => w.path === pairPath)!.data as { answers: number; consumed: boolean };
  assert.equal(pairWrite.answers, 2); assert.equal(pairWrite.consumed, true);
  assert.ok(writes.some(w => w.op === 'create' && w.path === 'userPreferences/student/events/key-2'));
});

test('ComparisonService.submit accepts a cross-category pair only when issued with allowCrossCategory', async () => {
  const a = listing('a', 'Seating'), b = listing('b', 'Lighting');
  const records = (allowCrossCategory?: boolean) => ({
    'userPreferences/student/issues/cross': { listingAId: 'a', listingBId: 'b', constraints: noConstraints, expiresAt: Date.now() + 60_000, consumed: false, ...(allowCrossCategory === undefined ? {} : { allowCrossCategory }) },
    'listings/a': a, 'listings/b': b,
  });
  const ok = fakeDb(records(true));
  assert.equal((await new ComparisonService(ok.db).submit('student', { comparisonId: 'cross', idempotencyKey: 'k', choice: 'selectedB' })).duplicate, false);
  const legacy = fakeDb(records());
  await assert.rejects(new ComparisonService(legacy.db).submit('student', { comparisonId: 'cross', idempotencyKey: 'k', choice: 'selectedB' }), /same category/);
  assert.equal(legacy.writes.length, 0);
});
