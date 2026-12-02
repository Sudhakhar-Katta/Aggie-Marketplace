// scripts/session-check.js against the Auth, Firestore and Storage emulators with real emulator ID tokens and real fetch.
// The snippet runs in node:vm with a fake IndexedDB holding exactly what the Firebase JS SDK saves (user.toJSON()).
//   firebase emulators:exec --project demo-aggie-furniture-plus --only auth,firestore,storage \
//     "node --test tests/lock-account.emulator.test.mjs tests/session-check.emulator.test.mjs"
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { initializeApp as initializeClient, deleteApp as deleteClient } from "firebase/app";
import { connectAuthEmulator, getAuth as getClientAuth, signInWithCustomToken, signInWithEmailAndPassword } from "firebase/auth";
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { runSessionCheck, sessionKey } from "./session-check-harness.mjs";

const PROJECT = process.env.GCLOUD_PROJECT;
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const STORAGE_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const API_KEY = "demo-api-key";

// The worktree's rules, with student() swapped in as needed. OLD = today's email-format rule.
const STUDENT_FN = /function student\(\) \{[\s\S]*?\n\s*\}/;
const OLD_STUDENT = "function student() {\n      return request.auth != null\n        && request.auth.token.email.lower().matches('^[^@]+@ucdavis[.]edu$');\n    }";
const NEW_STUDENT = "function student() {\n      return request.auth != null\n        && request.auth.token.firebase.sign_in_provider == 'custom'\n        && request.auth.token.ucdavis == true;\n    }";
const hasNewRule = text => text.includes("sign_in_provider == 'custom'") && text.includes("ucdavis == true");
function withStudent(text, body) {
  assert.equal(text.match(new RegExp(STUDENT_FN.source, "g"))?.length, 1, "expected exactly one student() function");
  return text.replace(STUDENT_FN, () => body); // a function, so "$'" in the rule isn't a replacement pattern
}

const hostPort = value => { const [host, port] = value.split(/:(?=\d+$)/); return { host, port: Number(port) }; };
let rules, testEnv, admin;
const clients = [];
async function useRules(kind) {
  await testEnv?.cleanup();
  testEnv = await initializeTestEnvironment({ projectId: PROJECT,
    firestore: { ...hostPort(FIRESTORE_HOST), rules: rules[kind].firestore },
    storage: { ...hostPort(STORAGE_HOST), rules: rules[kind].storage },
  });
}

/** Sign in with the real Firebase JS SDK and return what it would save in IndexedDB for the site. */
async function savedSession(signIn) {
  const app = initializeClient({ apiKey: API_KEY, projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com` }, `session-check-${clients.length}`);
  clients.push(app);
  const auth = getClientAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  await signIn(auth);
  const value = auth.currentUser.toJSON();
  return { uid: value.uid, idToken: value.stsTokenManager.accessToken, refreshToken: value.stsTokenManager.refreshToken,
    entries: [{ fbase_key: sessionKey(API_KEY), value }] };
}

const settings = (session, overrides) => ({
  expectedUid: session.uid, expectedSignInType: "password", projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com`,
  expectedFirestoreCode: 200, expectedStorageCode: 404,
  firestoreOrigin: `http://${FIRESTORE_HOST}`, storageOrigin: `http://${STORAGE_HOST}`, ...overrides,
});
const check = (session, overrides) => runSessionCheck({ settings: settings(session, overrides), entries: session.entries, fetch });

function assertNothingLeaked(run, session) {
  for (const text of [run.printed, JSON.stringify(run.report)]) {
    for (const secret of [session.idToken, session.idToken.split(".")[1], session.refreshToken, "@ucdavis.edu"]) assert.ok(!text.includes(secret));
  }
  assert.deepEqual(run.db.violations, []);
  for (const call of run.fetchCalls) assert.equal(call.init.method, "GET");
}

let oldSession, googleSession, rulesNote;
before(async () => {
  assert.ok(AUTH_HOST && FIRESTORE_HOST && STORAGE_HOST, "run under `firebase emulators:exec --only auth,firestore,storage`");
  assert.ok(PROJECT?.startsWith("demo-"), "emulator tests only run against a demo- project");
  const files = {
    firestore: await readFile(new URL("../firestore.rules", import.meta.url), "utf8"),
    storage: await readFile(new URL("../storage.rules", import.meta.url), "utf8"),
  };
  const fileHasNewRule = hasNewRule(files.firestore) && hasNewRule(files.storage);
  rules = {
    old: { firestore: withStudent(files.firestore, OLD_STUDENT), storage: withStudent(files.storage, OLD_STUDENT) },
    new: fileHasNewRule ? files : { firestore: withStudent(files.firestore, NEW_STUDENT), storage: withStudent(files.storage, NEW_STUDENT) },
  };
  rulesNote = fileHasNewRule
    ? "new ruleset: the worktree's firestore.rules and storage.rules as they are"
    : "new ruleset: the worktree's rules don't have the new student() yet, so the plan's access rule was swapped in";

  admin = initializeAdmin({ projectId: PROJECT }, "session-check-emulator-test");
  const adminAuth = getAdminAuth(admin);
  const suffix = Date.now().toString(36);
  // A made-up old moderator with a password, like the 2 live accounts, and a saved setup (users/<uid>).
  await adminAuth.createUser({ uid: `old-moderator-${suffix}`, email: `old.moderator.${suffix}@ucdavis.edu`, password: "old-password-123" });
  oldSession = await savedSession(auth => signInWithEmailAndPassword(auth, `old.moderator.${suffix}@ucdavis.edu`, "old-password-123"));
  const customToken = await adminAuth.createCustomToken(`google-student-${suffix}`, { ucdavis: true });
  googleSession = await savedSession(auth => signInWithCustomToken(auth, customToken));
  await useRules("old");
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), `users/${oldSession.uid}`), { onboardingVersion: 1, intent: "both", updatedAt: 1 });
  });
});
after(async () => {
  await testEnv?.cleanup();
  for (const app of clients) await deleteClient(app);
  if (admin) await deleteAdmin(admin);
});

test("step 3 (today's rules): the old password session passes with Firestore 200 and Storage 404", async () => {
  await useRules("old");
  const run = await check(oldSession);
  assert.equal(run.report.result, "PASS", run.printed);
  assert.deepEqual([run.report.uid, run.report.signInType, run.report.firestore, run.report.storage], [oldSession.uid, "password", 200, 404]);
  assert.ok(run.report.minutesLeft >= 50, "a fresh emulator token has about an hour left");
  assertNothingLeaked(run, oldSession);
});

test("step 3: a UC Davis Google (custom-token) session fails because of its sign-in type", async () => {
  await useRules("old");
  const run = await check(googleSession, { expectedUid: googleSession.uid });
  assert.equal(run.report.result, "FAIL");
  assert.equal(run.report.signInType, "custom");
  assert.match(run.report.reasons.join(" "), /Wrong sign-in type/);
  assert.equal(run.fetchCalls.length, 0, "no request is sent with a token that already failed");
  assertNothingLeaked(run, googleSession);
  // Why the type check matters: today's rules refuse this session too, so its codes alone would look like step 6.
  const codesOnly = await check(googleSession, { expectedUid: googleSession.uid, expectedSignInType: "custom", expectedFirestoreCode: 403, expectedStorageCode: 403 });
  assert.equal(codesOnly.report.result, "PASS", codesOnly.printed);
});

test("step 6 (new rules): the same password session gets Firestore 403 and Storage 403", async t => {
  t.diagnostic(rulesNote);
  await useRules("new");
  const run = await check(oldSession, { expectedFirestoreCode: 403, expectedStorageCode: 403 });
  assert.equal(run.report.result, "PASS", run.printed);
  assert.deepEqual([run.report.firestore, run.report.storage], [403, 403]);
  assertNothingLeaked(run, oldSession);
  const step3Again = await check(oldSession);
  assert.equal(step3Again.report.result, "FAIL");
  assert.match(step3Again.report.reasons.join(" "), /Firestore returned 403, expected 200.*Storage returned 403, expected 404/);
  // And the new rules really are the new ones: they let the custom-token session read (nothing there, so 404s).
  const google = await check(googleSession, { expectedUid: googleSession.uid, expectedSignInType: "custom", expectedFirestoreCode: 404, expectedStorageCode: 404 });
  assert.equal(google.report.result, "PASS", google.printed);
});
