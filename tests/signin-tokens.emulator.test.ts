// Real sign-ins against the Auth, Firestore and Storage emulators (rules loaded from firestore.rules / storage.rules by
// the emulator config), using the browser SDK the app uses. Complements tests/rules.test.mjs, which uses mock tokens.
// Run: firebase emulators:exec --project demo-aggie-furniture-plus --only auth,firestore,storage "npm run test:signin:emulator"
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { deleteApp as deleteClientApp, initializeApp as initializeClientApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, EmailAuthProvider, getAuth as getClientAuth, GoogleAuthProvider, linkWithCredential, signInWithCredential, signInWithCustomToken, signInWithEmailAndPassword, updateProfile, type Auth as ClientAuth } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getFirestore as getClientFirestore, terminate } from "firebase/firestore";
import { connectStorageEmulator, getBytes, getStorage, ref } from "firebase/storage";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { hasUcDavisAccess } from "../src/lib/access.ts";
import { emulatorCustomToken } from "../src/lib/emulator-sign-in.ts";

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST;
const STORAGE = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
assert.ok(AUTH && FIRESTORE && STORAGE, "Run inside `firebase emulators:exec --only auth,firestore,storage`.");
const projectId = "demo-aggie-furniture-plus";
let admin: App;
const apps: FirebaseApp[] = [];

/** A separate browser profile: its own app, so sessions don't replace each other. */
function profile() {
  const app = initializeClientApp({ projectId, apiKey: "demo-api-key", appId: "1:0:web:0", storageBucket: `${projectId}.appspot.com` }, `profile-${randomUUID()}`);
  apps.push(app);
  const auth = getClientAuth(app);
  connectAuthEmulator(auth, `http://${AUTH}`, { disableWarnings: true });
  const db = getClientFirestore(app);
  const [fsHost, fsPort] = FIRESTORE!.split(":");
  connectFirestoreEmulator(db, fsHost, Number(fsPort));
  const storage = getStorage(app);
  const [stHost, stPort] = STORAGE!.split(":");
  connectStorageEmulator(storage, stHost, Number(stPort));
  return { app, auth, db, storage };
}
type Profile = ReturnType<typeof profile>;

/** What the rules let this session do: read its own users/<uid> record and a made-up photo (both missing, so "allowed" = not found). */
async function probe(session: Profile) {
  const uid = session.auth.currentUser!.uid;
  const firestore = await getDoc(doc(session.db, "users", uid)).then(() => "allowed", (error: { code?: string }) => error.code === "permission-denied" ? "denied" : `error:${error.code}`);
  const storage = await getBytes(ref(session.storage, "listings/check/check/check")).then(() => "allowed", (error: { code?: string }) =>
    error.code === "storage/object-not-found" ? "allowed" : error.code === "storage/unauthorized" ? "denied" : `error:${error.code}`);
  return { firestore, storage };
}
const allowed = { firestore: "allowed", storage: "allowed" };
const denied = { firestore: "denied", storage: "denied" };
const claimsOf = async (auth: ClientAuth, refresh = false) => (await auth.currentUser!.getIdTokenResult(refresh)).claims;
/** A made-up Google ID token: the Auth emulator accepts unsigned ones for Google sign-in and linking. */
const fakeGoogleIdToken = (sub: string, email: string) => {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part({ sub, email, email_verified: true, iss: "https://accounts.google.com", aud: "x", iat: 1, exp: 9_999_999_999 })}.`;
};

before(() => { admin = initializeApp({ projectId }, `tokens-${randomUUID()}`); });
after(async () => {
  for (const app of apps) { await terminate(getClientFirestore(app)).catch(() => undefined); await deleteClientApp(app); }
  await deleteApp(admin);
});

test("our server's sign-in is allowed, and keeps access after renewal, a name change and a reload", async () => {
  const student = profile();
  const uid = `s-${randomUUID().slice(0, 8)}`;
  await signInWithCustomToken(student.auth, await getAuth(admin).createCustomToken(uid, { ucdavis: true }));
  const claims = await claimsOf(student.auth);
  assert.equal((claims.firebase as { sign_in_provider: string }).sign_in_provider, "custom");
  assert.equal(claims.ucdavis, true);
  assert.equal(hasUcDavisAccess(claims), true);
  assert.deepEqual(await probe(student), allowed);
  // Renewal keeps the developer claim (the emulator does; the plan's Identity Platform test saw the same at 1 and 2 hours).
  assert.equal(hasUcDavisAccess(await claimsOf(student.auth, true)), true);
  // The name step: updateProfile returns new tokens, which must keep the mark, or the student would lose access.
  await updateProfile(student.auth.currentUser!, { displayName: "Aggie" });
  await student.auth.currentUser!.reload();
  assert.equal(student.auth.currentUser!.displayName, "Aggie");
  assert.equal(hasUcDavisAccess(await claimsOf(student.auth)), true);
  assert.equal(hasUcDavisAccess(await claimsOf(student.auth, true)), true);
  assert.deepEqual(await probe(student), allowed);
  // Nothing from Google is on the account, and the mark is not a permanent claim.
  const record = await getAuth(admin).getUser(uid);
  assert.equal(record.email, undefined);
  assert.equal(record.customClaims, undefined);
});

test("the page's emulator test sign-in works the same way", async () => {
  const tester = profile();
  await signInWithCustomToken(tester.auth, emulatorCustomToken(`test-${randomUUID().slice(0, 8)}`));
  assert.equal(hasUcDavisAccess(await claimsOf(tester.auth)), true);
  assert.deepEqual(await probe(tester), allowed);
});

test("a custom-token sign-in without the mark is refused", async () => {
  const session = profile();
  await signInWithCustomToken(session.auth, await getAuth(admin).createCustomToken(`n-${randomUUID().slice(0, 8)}`));
  assert.equal(hasUcDavisAccess(await claimsOf(session.auth)), false);
  assert.deepEqual(await probe(session), denied);
});

test("a permanent ucdavis claim on a password or Google account is refused", async () => {
  const email = `perm.${randomUUID().slice(0, 8)}@ucdavis.edu`;
  const passwordUser = await getAuth(admin).createUser({ email, password: "local-test-only-123", emailVerified: true });
  await getAuth(admin).setCustomUserClaims(passwordUser.uid, { ucdavis: true });
  const passwordSession = profile();
  await signInWithEmailAndPassword(passwordSession.auth, email, "local-test-only-123");
  const passwordClaims = await claimsOf(passwordSession.auth);
  assert.equal(passwordClaims.ucdavis, true);
  assert.equal(hasUcDavisAccess(passwordClaims), false);
  assert.deepEqual(await probe(passwordSession), denied);

  const googleSession = profile();
  const googleEmail = `g.${randomUUID().slice(0, 8)}@ucdavis.edu`;
  const credential = await signInWithCredential(googleSession.auth, GoogleAuthProvider.credential(fakeGoogleIdToken(`g${Date.now()}`, googleEmail)));
  await getAuth(admin).setCustomUserClaims(credential.user.uid, { ucdavis: true });
  const googleClaims = await claimsOf(googleSession.auth, true);
  assert.equal(googleClaims.ucdavis, true);
  assert.equal((googleClaims.firebase as { sign_in_provider: string }).sign_in_provider, "google.com");
  assert.equal(hasUcDavisAccess(googleClaims), false);
  assert.deepEqual(await probe(googleSession), denied);
});

test("sign-in methods added from a student's session give sessions the rules refuse", async () => {
  const student = profile();
  const uid = `v-${randomUUID().slice(0, 8)}`;
  await signInWithCustomToken(student.auth, await getAuth(admin).createCustomToken(uid, { ucdavis: true }));
  // Someone at the student's computer adds their own password, then signs in with it elsewhere.
  const email = `intruder.${randomUUID().slice(0, 8)}@example.com`;
  await linkWithCredential(student.auth.currentUser!, EmailAuthProvider.credential(email, "intruder-password-1"));
  const intruder = profile();
  await signInWithEmailAndPassword(intruder.auth, email, "intruder-password-1");
  assert.equal(intruder.auth.currentUser!.uid, uid, "same account");
  assert.equal(hasUcDavisAccess(await claimsOf(intruder.auth)), false);
  assert.deepEqual(await probe(intruder), denied);
  assert.deepEqual(await probe(intruder), denied, "and after renewal");
  // The same with their own Google account linked.
  const linkedGoogle = `x${Date.now()}`;
  await linkWithCredential(student.auth.currentUser!, GoogleAuthProvider.credential(fakeGoogleIdToken(linkedGoogle, `${linkedGoogle}@gmail.com`)));
  const viaGoogle = profile();
  await signInWithCredential(viaGoogle.auth, GoogleAuthProvider.credential(fakeGoogleIdToken(linkedGoogle, `${linkedGoogle}@gmail.com`)));
  assert.equal(viaGoogle.auth.currentUser!.uid, uid);
  assert.deepEqual(await probe(viaGoogle), denied);
  await viaGoogle.auth.currentUser!.getIdToken(true);
  assert.deepEqual(await probe(viaGoogle), denied, "and after renewal");
});

test("version 1's attack: an attacker's password account on the student's address gets nothing", async () => {
  const address = `victim.${randomUUID().slice(0, 8)}@ucdavis.edu`;
  const attackerAccount = await getAuth(admin).createUser({ email: address, password: "attacker-password-1" });
  const attacker = profile();
  await signInWithEmailAndPassword(attacker.auth, address, "attacker-password-1");
  // The student "confirms" the address later (as a verification link would): still refused.
  await getAuth(admin).updateUser(attackerAccount.uid, { emailVerified: true });
  await attacker.auth.currentUser!.getIdToken(true);
  assert.equal((await claimsOf(attacker.auth)).email_verified, true);
  assert.deepEqual(await probe(attacker), denied);
});

test("a disabled account can't sign in with a token from our server", async () => {
  const uid = `d-${randomUUID().slice(0, 8)}`;
  await getAuth(admin).createUser({ uid, disabled: true });
  const session = profile();
  await assert.rejects(signInWithCustomToken(session.auth, await getAuth(admin).createCustomToken(uid, { ucdavis: true })), (error: { code?: string }) => error.code === "auth/user-disabled");
});
