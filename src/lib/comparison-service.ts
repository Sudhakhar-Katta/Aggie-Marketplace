import { createHash, randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { Listing } from './domain.ts';
import { canCompare, constraints, eligible, encode, initialState, learn, pairKey, recommend, selectPair, validateState, type Constraints, type PreferenceState, type Choice } from './preferences.ts';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const validId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(v);
export class ComparisonService {
  private db: Firestore;
  constructor(db: Firestore) { this.db = db; }
  async next(uid: string, input: unknown) {
    const c = constraints(input), root = this.db.collection('userPreferences').doc(uid);
    return this.db.runTransaction(async tx => {
      const [model, inventory, history] = await Promise.all([tx.get(root), tx.get(this.db.collection('listings').where('status', '==', 'available').limit(200)), tx.get(root.collection('pairs'))]);
      const state = model.exists ? validateState(model.data() as PreferenceState) : initialState();
      const items = inventory.docs.map(d => ({ ...d.data(), id: d.id }) as Listing);
      const owners = [...new Set(items.map(i => i.ownerId))];
      const blocks = await Promise.all(owners.map(async owner => {
        const [a, b] = await Promise.all([tx.get(this.db.doc(`users/${uid}/blocks/${owner}`)), tx.get(this.db.doc(`users/${owner}/blocks/${uid}`))]);
        return a.exists || b.exists ? owner : null;
      }));
      const ranked = recommend(items.filter(i => !blocks.includes(i.ownerId)), uid, c, state);
      const seen = new Set(history.docs.filter(d => d.data().consumed || d.data().expiresAt > Date.now()).map(d => d.data().key as string));
      const pair = selectPair(ranked, state, seen, history.size);
      if (!pair) return { comparison: null, recommendations: ranked.slice(0, 12), state };
      const id = randomUUID(), expiresAt = Date.now() + 30 * 60 * 1000, key = pairKey(pair[0].id, pair[1].id);
      tx.set(root.collection('issues').doc(id), { listingAId: pair[0].id, listingBId: pair[1].id, constraints: c, expiresAt, consumed: false });
      tx.set(root.collection('pairs').doc(hash(key)), { key, expiresAt, consumed: false });
      return { comparison: { id, a: pair[0], b: pair[1] }, recommendations: ranked.slice(0, 12), state };
    });
  }
  async submit(uid: string, input: unknown) {
    const body = input as Record<string, unknown>;
    if (!body || !validId(body.comparisonId) || !validId(body.idempotencyKey) || !['selectedA', 'selectedB', 'skip'].includes(body.choice as string)) throw new Error('Invalid comparison request.');
    const { comparisonId, idempotencyKey } = body as { comparisonId: string; idempotencyKey: string }, choice = body.choice as Choice;
    const root = this.db.collection('userPreferences').doc(uid), issueRef = root.collection('issues').doc(comparisonId), receiptRef = root.collection('events').doc(idempotencyKey);
    return this.db.runTransaction(async tx => {
      const [issueSnap, receipt, model] = await Promise.all([tx.get(issueRef), tx.get(receiptRef), tx.get(root)]);
      if (receipt.exists) {
        if (receipt.data()!.comparisonId !== comparisonId || receipt.data()!.choice !== choice) throw new Error('Idempotency key already used for another choice.');
        return { modelVersion: receipt.data()!.modelVersion, duplicate: true };
      }
      const issue = issueSnap.data();
      if (!issue || issue.consumed || issue.expiresAt < Date.now()) throw new Error('Comparison expired or already answered. Load another pair.');
      const [aSnap, bSnap] = await Promise.all([tx.get(this.db.collection('listings').doc(issue.listingAId)), tx.get(this.db.collection('listings').doc(issue.listingBId))]);
      const a = { ...aSnap.data(), id: aSnap.id } as Listing, b = { ...bSnap.data(), id: bSnap.id } as Listing;
      const c = constraints(issue.constraints as Constraints);
      if (!aSnap.exists || !bSnap.exists || a.id === b.id || !eligible(a, uid, c) || !eligible(b, uid, c)) throw new Error('Furniture is no longer eligible. Load another pair.');
      if (!canCompare(a, b)) throw new Error('Comparisons require two listings in the same category. Load another pair.');
      const blockSnaps = await Promise.all([a.ownerId, b.ownerId].flatMap(owner => [tx.get(this.db.doc(`users/${uid}/blocks/${owner}`)), tx.get(this.db.doc(`users/${owner}/blocks/${uid}`))]));
      const key = pairKey(a.id, b.id), pairRef = root.collection('pairs').doc(hash(key)), pair = await tx.get(pairRef);
      if (blockSnaps.some(s => s.exists) || pair.data()?.consumed) throw new Error('This pair can no longer be answered.');
      const before = model.exists ? validateState(model.data() as PreferenceState) : initialState();
      const xA = encode(a), xB = encode(b), after = learn(before, xA, xB, choice);
      tx.set(root, { ...after, updatedAt: Date.now() });
      tx.update(issueRef, { consumed: true }); tx.set(pairRef, { key, consumed: true, expiresAt: issue.expiresAt });
      tx.create(receiptRef, { comparisonId, choice, listingAId: a.id, listingBId: b.id, xA, xB, featureSchemaVersion: after.featureSchemaVersion, modelVersion: after.modelVersion, createdAt: Date.now() });
      return { modelVersion: after.modelVersion, duplicate: false };
    });
  }
}
