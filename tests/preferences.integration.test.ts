import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { ComparisonService } from '../src/lib/comparison-service.ts';
import { comparisonConstraints, recommend, noConstraints, type PreferenceState } from '../src/lib/preferences.ts';
import { defaultShoppingFilters, type Listing } from '../src/lib/domain.ts';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Set FIRESTORE_EMULATOR_HOST=127.0.0.1:8080; integration tests must never use production.');
const app = initializeApp({ projectId: 'demo-aggie-furniture-plus' }, 'preference-tests');
const db = getFirestore(app), service = new ComparisonService(db), prefix = `test-${Date.now()}`;
const a: Listing = { id: `${prefix}-a`, ownerId: `${prefix}-seller`, ownerName: 'Seller', title: 'Test desk', description: 'A test furniture listing', price: 10, category: 'Desks & tables', condition: 'Good', area: 'Central Davis', dimensions: '40 in', imageUrls: ['/test.jpg'], status: 'available', hidden: false, reportCount: 0, createdAt: 1 };
const b: Listing = { ...a, id: `${prefix}-b`, price: 400 };
const users = ['alice','bob','concurrent','skip','invalid'].map(n => `${prefix}-${n}`);
before(async () => { for (const item of [a,b]) { const { id, ...data } = item; await db.collection('listings').doc(id).set(data); } });
after(async () => { for (const uid of users) await db.recursiveDelete(db.collection('userPreferences').doc(uid)); for (const item of [a,b]) await db.collection('listings').doc(item.id).delete(); await deleteApp(app); });
async function issue(uid: string, id: string, aId = a.id, bId = b.id) {
  await db.doc(`userPreferences/${uid}/issues/${id}`).set({ listingAId:aId, listingBId:bId, constraints:noConstraints, expiresAt:Date.now()+60000, consumed:false });
}

test('minimum price and selected conditions are enforced by server-issued comparisons', async () => {
  const min = await service.next(users[4], { ...noConstraints, minPrice: 20, conditions: ['Good'] });
  assert.equal(min.comparison, null);
  assert.deepEqual(min.recommendations.map(i => i.id), [b.id]);
  const condition = await service.next(users[4], { ...noConstraints, conditions: ['Fair'] });
  assert.equal(condition.comparison, null);
  assert.deepEqual(condition.recommendations, []);
  await assert.rejects(service.next(users[4], { ...noConstraints, minPrice: 50, maxPrice: 20 }));
});
test('Firebase persists independent opposite tastes; retries and forged fields cannot train twice or another UID', async () => {
  const [alice,bob] = users;
  await issue(alice,'one'); await issue(bob,'one');
  const body = { comparisonId:'one', idempotencyKey:'receipt', choice:'selectedA', userId:bob, price:0, features:[999], status:'available' };
  await Promise.all([service.submit(alice,body),service.submit(alice,body)]);
  await service.submit(bob,{ ...body,choice:'selectedB' });
  const aliceState = (await db.doc(`userPreferences/${alice}`).get()).data() as PreferenceState;
  const bobState = (await db.doc(`userPreferences/${bob}`).get()).data() as PreferenceState;
  assert.equal(aliceState.interactionCount,1); assert.equal(bobState.interactionCount,1);
  assert.equal(recommend([a,b],alice,noConstraints,aliceState)[0].id,a.id);
  assert.equal(recommend([a,b],bob,noConstraints,bobState)[0].id,b.id);
  assert.equal((await new ComparisonService(db).next(alice,noConstraints)).state.interactionCount,1);
  await assert.rejects(service.submit(alice,{ ...body,choice:'selectedB' }));
  // Consumption is per issue: the same pair (even reversed) issued again under a new id can be answered once more.
  await issue(alice,'reverse',b.id,a.id);
  assert.equal((await service.submit(alice,{ comparisonId:'reverse',idempotencyKey:'reverse',choice:'selectedA' })).duplicate,false);
  await assert.rejects(service.submit(alice,{ comparisonId:'reverse',idempotencyKey:'reverse-again',choice:'selectedA' }));
});
test('concurrent distinct comparisons retain both updates; skip is untrained', async () => {
  const uid=users[2], c={ ...a,id:`${prefix}-c` };
  const {id,...data}=c; await db.collection('listings').doc(id).set(data);
  try {
    await issue(uid,'one'); await issue(uid,'two',a.id,c.id);
    await Promise.all(['one','two'].map(id => service.submit(uid,{ comparisonId:id,idempotencyKey:id,choice:'selectedA' })));
    assert.equal((await db.doc(`userPreferences/${uid}`).get()).data()!.interactionCount,2);
    await issue(users[3],'skip'); await service.submit(users[3],{ comparisonId:'skip',idempotencyKey:'skip',choice:'skip' });
    assert.equal((await db.doc(`userPreferences/${users[3]}`).get()).data()!.interactionCount,0);
  } finally { await db.collection('listings').doc(c.id).delete(); }
});
test('invalid, expired, missing, sold, own, constrained and blocked pairs fail safely', async () => {
  const uid=users[4];
  await assert.rejects(service.submit(uid,{ comparisonId:'invented',idempotencyKey:'x',choice:'selectedA' }));
  await issue(uid,'bad');
  await assert.rejects(service.submit(uid,{ comparisonId:'bad',idempotencyKey:'bad',choice:'save' }));
  for (const patch of [{status:'sold'}, {status:'reserved'}, {ownerId:uid}, {price:10001}, {category:'Seating'}]) {
    await db.collection('listings').doc(a.id).update(patch);
    await assert.rejects(service.submit(uid,{ comparisonId:'bad',idempotencyKey:'bad',choice:'selectedA' }));
    const {id,...data}=a; await db.collection('listings').doc(id).set(data);
  }
  await db.doc(`userPreferences/${uid}/issues/bad`).update({ constraints:{...noConstraints,maxPrice:1} });
  await assert.rejects(service.submit(uid,{ comparisonId:'bad',idempotencyKey:'bad',choice:'selectedA' }));
  await issue(uid,'missing','missing',b.id);
  await assert.rejects(service.submit(uid,{ comparisonId:'missing',idempotencyKey:'missing',choice:'selectedA' }));
  await issue(uid,'blocked'); await db.doc(`users/${a.ownerId}/blocks/${uid}`).set({createdAt:1});
  try { await assert.rejects(service.submit(uid,{ comparisonId:'blocked',idempotencyKey:'blocked',choice:'selectedA' })); }
  finally { await db.doc(`users/${a.ownerId}/blocks/${uid}`).delete(); }
  assert.equal((await db.doc(`userPreferences/${uid}`).get()).exists,false);
});
test('authenticated HTTP API isolates two UC Davis Google students and rejects other sign-ins', { skip: !process.env.PREFERENCE_API_URL }, async () => {
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST, 'Auth emulator required');
  const auth = getAuth(app), ids: string[] = [];
  const identityToolkit = (method: string, body: object) => fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=local-emulator`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,returnSecureToken:true})});
  // A sign-in like /api/auth/google makes: a custom token marked ucdavis: true (or, for the refused case, unmarked).
  async function account(name: string, marked = true) {
    const uid = `${prefix}-${name}`; ids.push(uid);
    const data = await (await identityToolkit('signInWithCustomToken', { token: await auth.createCustomToken(uid, marked ? { ucdavis: true } : undefined) })).json();
    assert.ok(data.idToken); return { uid, token:data.idToken as string };
  }
  // An old-style password account on a verified @ucdavis.edu address, even with a permanent ucdavis claim.
  async function passwordAccount(name: string) {
    const email = `${prefix}-${name}@ucdavis.edu`, password = 'Local-test-only-123!';
    const user = await auth.createUser({ email, password, emailVerified: true }); ids.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { ucdavis: true });
    const data = await (await identityToolkit('signInWithPassword', { email, password })).json();
    assert.ok(data.idToken); return { uid:user.uid, token:data.idToken as string };
  }
  async function call(token: string | null, body: object) {
    return fetch(process.env.PREFERENCE_API_URL!, {method:'POST',headers:{'Content-Type':'application/json',...(token ? {Authorization:`Bearer ${token}`} : {})},body:JSON.stringify(body)});
  }
  try {
    assert.equal((await call(null,{action:'next'})).status,401);
    assert.equal((await call('invalid',{action:'next'})).status,401);
    for (const student of [await account('unmarked',false),await passwordAccount('password')]) assert.equal((await call(student.token,{action:'next'})).status,403);
    const alice=await account('http-alice'), bob=await account('http-bob');
    for (const [student,desired] of [[alice,a.id],[bob,b.id]] as const) {
      const next=await call(student.token,{action:'next',constraints:comparisonConstraints({ ...defaultShoppingFilters, maxPrice:500, condition:'Good' })}); assert.equal(next.status,200);
      const issued=await next.json(); assert.ok(issued.comparison);
      const submission={action:'submit',comparisonId:issued.comparison.id,idempotencyKey:'http-choice',choice:issued.comparison.a.id === desired ? 'selectedA':'selectedB',userId: student.uid === alice.uid ? bob.uid : alice.uid,features:[999]};
      const responses=await Promise.all([call(student.token,submission),call(student.token,submission)]);
      assert.ok(responses.every(r=>r.status===200));
      const refreshed=await (await call(student.token,{action:'next'})).json();
      assert.equal(refreshed.state.interactionCount,1);
      assert.equal(refreshed.recommendations[0].id,desired);
    }
  } finally { for (const uid of ids) { await db.recursiveDelete(db.collection('userPreferences').doc(uid)); await auth.deleteUser(uid); } }
});
