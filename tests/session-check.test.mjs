// Unit tests for scripts/session-check.js: the real file runs in node:vm with a fake IndexedDB and a fake fetch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeIdToken, runSessionCheck, sessionKey } from "./session-check-harness.mjs";

const PROJECT = "aggie-furniture-plus";
const UID = "OldModeratorUid0000000000001";
const STEP3 = {
  expectedUid: UID, expectedSignInType: "password", projectId: PROJECT, storageBucket: `${PROJECT}.firebasestorage.app`,
  expectedFirestoreCode: 200, expectedStorageCode: 404,
  firestoreOrigin: "https://firestore.googleapis.com", storageOrigin: "https://firebasestorage.googleapis.com",
};
const STEP6 = { ...STEP3, expectedFirestoreCode: 403, expectedStorageCode: 403 };
const REFRESH = "REFRESH-TOKEN-must-never-be-used-or-shown";

function savedSession({ uid = UID, provider = "password", minutes = 30, aud = PROJECT, extra = {} } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const idToken = fakeIdToken({
    iss: `https://securetoken.google.com/${aud}`, aud, auth_time: now - 600, user_id: uid, sub: uid, iat: now - 60,
    exp: now + minutes * 60, email: "old.moderator@ucdavis.edu", firebase: { sign_in_provider: provider, identities: {} }, ...extra,
  });
  const value = { uid, email: "old.moderator@ucdavis.edu", emailVerified: false, isAnonymous: false, providerData: [],
    stsTokenManager: { refreshToken: REFRESH, accessToken: idToken, expirationTime: (now + minutes * 60) * 1000 },
    createdAt: "1", lastLoginAt: "2", apiKey: "public-api-key", appName: "[DEFAULT]" };
  return { idToken, entries: [{ fbase_key: sessionKey("public-api-key"), value }, { fbase_key: "__sak", value: "1" }] };
}

/** fetch that answers by URL and records nothing else; any non-GET request fails the test. */
function fakeFetch(codes) {
  return async (url, init) => {
    assert.equal(init?.method, "GET");
    const code = String(url).startsWith("https://firestore.googleapis.com/") ? codes.firestore : codes.storage;
    return new Response(code === 404 || code === 403 ? "{\"error\":{}}" : "{}", { status: code });
  };
}

/** The token and refresh token must never appear in anything printed or returned. */
function assertNoSecrets(run, idToken) {
  for (const text of [run.printed, JSON.stringify(run.report)]) {
    assert.ok(!text.includes(idToken), "the ID token was shown");
    assert.ok(!text.includes(idToken.split(".")[1]), "the token payload was shown");
    assert.ok(!text.includes(REFRESH), "the refresh token was shown");
    assert.ok(!text.includes("old.moderator@ucdavis.edu"), "the email was shown");
  }
  assert.deepEqual(run.db.violations, []);
  assert.equal(run.db.created, false);
  for (const call of run.fetchCalls) {
    assert.equal(call.init.method, "GET");
    assert.ok(!JSON.stringify(call).includes(REFRESH), "the refresh token was sent");
  }
}

test("step 3 passes for the old password session with 200 and 404, sending only two GETs", async () => {
  const { idToken, entries } = savedSession();
  const run = await runSessionCheck({ settings: STEP3, entries, fetch: fakeFetch({ firestore: 200, storage: 404 }) });
  assert.equal(run.report.result, "PASS", run.printed);
  assert.deepEqual([run.report.uid, run.report.signInType, run.report.firestore, run.report.storage], [UID, "password", 200, 404]);
  assert.ok(run.report.minutesLeft >= 28 && run.report.minutesLeft <= 30);
  assert.deepEqual(run.fetchCalls.map(call => call.url), [
    `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/users/${UID}`,
    `https://firebasestorage.googleapis.com/v0/b/${PROJECT}.firebasestorage.app/o/listings%2Fcheck%2Fcheck%2Fcheck`,
  ]);
  assert.equal(run.fetchCalls[0].init.headers.Authorization, `Bearer ${idToken}`);
  assert.equal(run.fetchCalls[1].init.headers.Authorization, `Firebase ${idToken}`);
  assert.equal(run.fetchCalls[0].init.credentials, "omit");
  assert.equal(run.db.closed, true);
  assert.match(run.printed, /Old-session check: PASS/);
  assertNoSecrets(run, idToken);
});

test("step 6 passes with 403 and 403, and fails if either code differs", async () => {
  const { idToken, entries } = savedSession();
  const pass = await runSessionCheck({ settings: STEP6, entries, fetch: fakeFetch({ firestore: 403, storage: 403 }) });
  assert.equal(pass.report.result, "PASS", pass.printed);
  for (const codes of [{ firestore: 200, storage: 403 }, { firestore: 403, storage: 404 }, { firestore: 200, storage: 404 }]) {
    const run = await runSessionCheck({ settings: STEP6, entries, fetch: fakeFetch(codes) });
    assert.equal(run.report.result, "FAIL");
    assert.ok(run.report.reasons.some(reason => /returned (200|404), expected 403/.test(reason)), run.printed);
    assertNoSecrets(run, idToken);
  }
});

test("fails without sending anything for the wrong uid", async () => {
  const { idToken, entries } = savedSession({ uid: "SomeoneElse" });
  const run = await runSessionCheck({ settings: STEP3, entries, fetch: fakeFetch({ firestore: 200, storage: 404 }) });
  assert.equal(run.report.result, "FAIL");
  assert.equal(run.report.uid, "SomeoneElse");
  assert.match(run.report.reasons.join(" "), /Wrong account/);
  assert.equal(run.fetchCalls.length, 0);
  assertNoSecrets(run, idToken);
});

test("fails without sending anything for the wrong sign-in type (a UC Davis Google custom-token session)", async () => {
  const { idToken, entries } = savedSession({ provider: "custom", extra: { ucdavis: true } });
  const run = await runSessionCheck({ settings: STEP3, entries, fetch: fakeFetch({ firestore: 200, storage: 404 }) });
  assert.equal(run.report.result, "FAIL");
  assert.equal(run.report.signInType, "custom");
  assert.match(run.report.reasons.join(" "), /Wrong sign-in type/);
  assert.equal(run.fetchCalls.length, 0);
  assertNoSecrets(run, idToken);
});

test("fails for an expired token (or one about to expire) and says to reload the site", async () => {
  for (const minutes of [-5, 0.5]) {
    const { idToken, entries } = savedSession({ minutes });
    const run = await runSessionCheck({ settings: STEP3, entries, fetch: fakeFetch({ firestore: 200, storage: 404 }) });
    assert.equal(run.report.result, "FAIL");
    assert.match(run.report.reasons.join(" "), /expired.*Reload a page of the site/);
    assert.equal(run.fetchCalls.length, 0);
    assertNoSecrets(run, idToken);
  }
});

test("fails for a token from another project", async () => {
  const { idToken, entries } = savedSession({ aud: "login-test-516412" });
  const run = await runSessionCheck({ settings: STEP3, entries, fetch: fakeFetch({ firestore: 200, storage: 404 }) });
  assert.equal(run.report.result, "FAIL");
  assert.match(run.report.reasons.join(" "), /isn't for project aggie-furniture-plus/);
  assertNoSecrets(run, idToken);
});

test("a missing session fails, and a missing database isn't created", async () => {
  for (const entries of [null, [], [{ fbase_key: "__sak", value: "1" }], [{ fbase_key: sessionKey("k"), value: { uid: UID } }]]) {
    const run = await runSessionCheck({ settings: STEP3, entries, fetch: fakeFetch({ firestore: 200, storage: 404 }) });
    assert.equal(run.report.result, "FAIL");
    assert.match(run.report.reasons.join(" "), /No saved sign-in|no ID token/);
    assert.equal(run.fetchCalls.length, 0);
    assert.deepEqual(run.db.violations, []);
    assert.equal(run.db.created, false);
  }
});

test("two saved sessions fail rather than guess", async () => {
  const a = savedSession(), b = savedSession({ uid: "Other" });
  const entries = [a.entries[0], { ...b.entries[0], fbase_key: sessionKey("another-key") }];
  const run = await runSessionCheck({ settings: STEP3, entries, fetch: fakeFetch({ firestore: 200, storage: 404 }) });
  assert.equal(run.report.result, "FAIL");
  assert.match(run.report.reasons.join(" "), /More than one/);
  assert.equal(run.fetchCalls.length, 0);
});

test("unfilled settings or a non-Google origin fail before reading anything", async () => {
  const { entries } = savedSession();
  for (const settings of [
    { ...STEP3, expectedUid: "" },
    { ...STEP3, expectedFirestoreCode: null },
    { ...STEP3, expectedStorageCode: "404" },
    { ...STEP3, firestoreOrigin: "https://example.com" },
    { ...STEP3, storageOrigin: "http://evil.test:9199" },
  ]) {
    const run = await runSessionCheck({ settings, entries, fetch: fakeFetch({ firestore: 200, storage: 404 }) });
    assert.equal(run.report.result, "FAIL", JSON.stringify(settings));
    assert.equal(run.db.opens, 0);
    assert.equal(run.fetchCalls.length, 0);
  }
});

test("a network failure fails the check without printing the error", async () => {
  const { idToken, entries } = savedSession();
  const run = await runSessionCheck({ settings: STEP3, entries, fetch: async () => { throw new TypeError(`Failed to fetch ${idToken}`); } });
  assert.equal(run.report.result, "FAIL");
  assert.equal(run.report.firestore, "request failed");
  assertNoSecrets(run, idToken);
});
