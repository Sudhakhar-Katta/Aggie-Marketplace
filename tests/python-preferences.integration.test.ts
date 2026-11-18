import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { ComparisonService } from '../src/lib/comparison-service.ts';
import { initialState, type PreferenceState } from '../src/lib/preferences.ts';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.PREFERENCE_PYTHON) throw new Error('Set FIRESTORE_EMULATOR_HOST and PREFERENCE_PYTHON; this test must never use production.');
const app = initializeApp({projectId:'demo-aggie-furniture-plus'}, 'python-parity-test');
const db = getFirestore(app), service = new ComparisonService(db), prefix = `python-${Date.now()}`;
const users = [`${prefix}-alice`, `${prefix}-bob`];
const listing = {ownerId:`${prefix}-seller`,ownerName:'Seller',title:'Test furniture',description:'Synthetic emulator fixture only',price:20,category:'Seating',condition:'Good',area:'Central Davis',dimensions:'40 in',imageUrls:['/test.jpg'],status:'available',createdAt:1};
before(async () => {
  await db.doc(`listings/${prefix}-a`).set(listing);
  await db.doc(`listings/${prefix}-b`).set({...listing,price:400,category:'Lighting'});
});
after(async () => {
  for (const uid of users) await db.recursiveDelete(db.doc(`userPreferences/${uid}`));
  for (const suffix of ['a','b']) await db.doc(`listings/${prefix}-${suffix}`).delete();
  await deleteApp(app);
});
test('Python replay matches the actual atomic Firestore updates and persisted event snapshots', async () => {
  const states: PreferenceState[] = [];
  for (const [index, uid] of users.entries()) {
    await db.doc(`userPreferences/${uid}/issues/pair`).set({listingAId:`${prefix}-a`,listingBId:`${prefix}-b`,constraints:{maxPrice:null,category:'All furniture',area:''},expiresAt:Date.now()+60000,consumed:false});
    const payload = {comparisonId:'pair',idempotencyKey:'receipt',choice:index===0?'selectedA':'selectedB'};
    await Promise.all([service.submit(uid,payload),service.submit(uid,payload)]);
    const state = (await db.doc(`userPreferences/${uid}`).get()).data() as PreferenceState;
    const event = (await db.doc(`userPreferences/${uid}/events/receipt`).get()).data()!;
    const python = spawnSync(process.env.PREFERENCE_PYTHON!, ['-m','ml.parity_bridge'], {encoding:'utf8',input:JSON.stringify({state:initialState(),xA:event.xA,xB:event.xB,choice:event.choice}),timeout:30000,windowsHide:true});
    assert.equal(python.status,0,python.stderr);
    const expected = JSON.parse(python.stdout).state as PreferenceState;
    assert.equal(state.interactionCount,1);
    assert.equal(state.featureSchemaVersion,expected.featureSchemaVersion);
    state.weights.forEach((value,index)=>assert.ok(Math.abs(value-expected.weights[index])<1e-12));
    states.push(state);
  }
  assert.notDeepEqual(states[0].weights,states[1].weights);
});
