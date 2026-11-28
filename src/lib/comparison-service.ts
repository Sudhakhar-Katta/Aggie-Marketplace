import { createHash, randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { Listing } from './domain.ts';
import { constraints, eligible, encode, initialState, learn, pairAllowed, pairKey, pickPair, recommend, validateState, type Constraints, type PreferenceState, type Choice } from './preferences.ts';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const validId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(v);
const ISSUE_TTL = 30 * 60 * 1000;

export interface IssueRecord { listingAId: string; listingBId: string; constraints: unknown; expiresAt: number; consumed: boolean; allowCrossCategory?: boolean; repeat?: boolean }
export interface ReceiptRecord { comparisonId: string; choice: string; modelVersion: number }
export type SubmissionDecision =
  | { kind: 'duplicate'; modelVersion: number }
  | { kind: 'reject'; message: string }
  | { kind: 'proceed' };

/**
 * Pure decision for a submit, before listings are read. Consumption is tracked per *issue*: a pair that was
 * answered before can be answered again through a newly issued comparison id. Idempotency per key is unchanged.
 */
export function evaluateSubmission(input: { comparisonId: string; choice: Choice; receipt?: ReceiptRecord | null; issue?: IssueRecord | null; now: number }): SubmissionDecision {
  const { comparisonId, choice, receipt, issue, now } = input;
  if (receipt) {
    if (receipt.comparisonId !== comparisonId || receipt.choice !== choice) return { kind: 'reject', message: 'Idempotency key already used for another choice.' };
    return { kind: 'duplicate', modelVersion: receipt.modelVersion };
  }
  if (!issue || issue.consumed || issue.expiresAt < now) return { kind: 'reject', message: 'Comparison expired or already answered. Load another pair.' };
  return { kind: 'proceed' };
}

/** Pair-level check at submit time: both listings still eligible, and the category rule the issue was made under. */
export function pairEligibility(a: Listing | null, b: Listing | null, uid: string, c: Constraints, issue: Pick<IssueRecord, 'allowCrossCategory'>): string | null {
  if (!a || !b || a.id === b.id || !eligible(a, uid, c) || !eligible(b, uid, c)) return 'Furniture is no longer eligible. Load another pair.';
  // Legacy issues (no allowCrossCategory) keep the original same-category requirement.
  if (!pairAllowed(a, b, issue.allowCrossCategory === true)) return 'Comparisons require two listings in the same category. Load another pair.';
  return null;
}

/** Optional `exclude`: the two listing ids on screen, so "Load another pair" never returns them. */
function excludeKey(value: unknown): string | null {
  return Array.isArray(value) && value.length === 2 && value.every(validId) ? pairKey(value[0], value[1]) : null;
}

export class ComparisonService {
  private db: Firestore;
  constructor(db: Firestore) { this.db = db; }
  async next(uid: string, input: unknown, exclude?: unknown) {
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
      const now = Date.now();
      // Seen = answered pairs (by answer time, oldest repeats first) plus pairs issued and still open.
      const seen = new Map<string, number>(), docs = history.docs.map(d => d.data());
      for (const d of docs) if (d.consumed || d.expiresAt > now) seen.set(d.key as string, (d.answeredAt as number | undefined) ?? (d.expiresAt as number) - ISSUE_TTL);
      const round = docs.reduce((sum, d) => sum + ((d.answers as number | undefined) ?? (d.consumed ? 1 : 0)), 0);
      const pick = pickPair(ranked, state, { uid, round, seen, exclude: excludeKey(exclude), allowCrossCategory: true });
      if (!pick) return { comparison: null, recommendations: ranked.slice(0, 12), state };
      const [a, b] = pick.pair, id = randomUUID(), expiresAt = now + ISSUE_TTL;
      tx.set(root.collection('issues').doc(id), { listingAId: a.id, listingBId: b.id, constraints: c, expiresAt, consumed: false, allowCrossCategory: true, repeat: pick.repeat });
      // Merge so a repeat keeps the pair's answer history (consumed/answeredAt/answers).
      tx.set(root.collection('pairs').doc(hash(pick.key)), { key: pick.key, expiresAt, lastIssueId: id }, { merge: true });
      return { comparison: { id, a, b, repeat: pick.repeat }, recommendations: ranked.slice(0, 12), state };
    });
  }
  async submit(uid: string, input: unknown) {
    const body = input as Record<string, unknown>;
    if (!body || !validId(body.comparisonId) || !validId(body.idempotencyKey) || !['selectedA', 'selectedB', 'skip'].includes(body.choice as string)) throw new Error('Invalid comparison request.');
    const { comparisonId, idempotencyKey } = body as { comparisonId: string; idempotencyKey: string }, choice = body.choice as Choice;
    const root = this.db.collection('userPreferences').doc(uid), issueRef = root.collection('issues').doc(comparisonId), receiptRef = root.collection('events').doc(idempotencyKey);
    return this.db.runTransaction(async tx => {
      const [issueSnap, receipt, model] = await Promise.all([tx.get(issueRef), tx.get(receiptRef), tx.get(root)]);
      const issue = issueSnap.data() as IssueRecord | undefined;
      const decision = evaluateSubmission({ comparisonId, choice, receipt: receipt.exists ? receipt.data() as ReceiptRecord : null, issue, now: Date.now() });
      if (decision.kind === 'duplicate') return { modelVersion: decision.modelVersion, duplicate: true };
      if (decision.kind === 'reject') throw new Error(decision.message);
      const [aSnap, bSnap] = await Promise.all([tx.get(this.db.collection('listings').doc(issue!.listingAId)), tx.get(this.db.collection('listings').doc(issue!.listingBId))]);
      const a = aSnap.exists ? { ...aSnap.data(), id: aSnap.id } as Listing : null, b = bSnap.exists ? { ...bSnap.data(), id: bSnap.id } as Listing : null;
      const c = constraints(issue!.constraints as Constraints);
      const problem = pairEligibility(a, b, uid, c, issue!);
      if (problem) throw new Error(problem);
      const blockSnaps = await Promise.all([a!.ownerId, b!.ownerId].flatMap(owner => [tx.get(this.db.doc(`users/${uid}/blocks/${owner}`)), tx.get(this.db.doc(`users/${owner}/blocks/${uid}`))]));
      const key = pairKey(a!.id, b!.id), pairRef = root.collection('pairs').doc(hash(key)), pair = await tx.get(pairRef);
      if (blockSnaps.some(s => s.exists)) throw new Error('This pair can no longer be answered.');
      const before = model.exists ? validateState(model.data() as PreferenceState) : initialState();
      const xA = encode(a!), xB = encode(b!), after = learn(before, xA, xB, choice), now = Date.now();
      const previous = pair.data() as { consumed?: boolean; answers?: number } | undefined;
      tx.set(root, { ...after, updatedAt: now });
      tx.update(issueRef, { consumed: true });
      tx.set(pairRef, { key, consumed: true, expiresAt: issue!.expiresAt, answeredAt: now, answers: (previous?.answers ?? (previous?.consumed ? 1 : 0)) + 1 }, { merge: true });
      tx.create(receiptRef, { comparisonId, choice, listingAId: a!.id, listingBId: b!.id, xA, xB, featureSchemaVersion: after.featureSchemaVersion, modelVersion: after.modelVersion, createdAt: now });
      return { modelVersion: after.modelVersion, duplicate: false };
    });
  }
}
