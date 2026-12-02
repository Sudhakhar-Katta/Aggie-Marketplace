// scripts/lock-account.mjs against the real Auth emulator (made-up accounts, demo- project only).
//   firebase emulators:exec --project demo-aggie-furniture-plus --only auth,firestore,storage \
//     "node --test tests/lock-account.emulator.test.mjs tests/session-check.emulator.test.mjs"
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { lockAccount } from "../scripts/lib/lock-account.mjs";

const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT;
const CLI = fileURLToPath(new URL("../scripts/lock-account.mjs", import.meta.url));
let app, auth;

before(() => {
  assert.ok(AUTH_HOST, "run under `firebase emulators:exec` (FIREBASE_AUTH_EMULATOR_HOST is not set)");
  assert.ok(PROJECT?.startsWith("demo-"), "emulator tests only run against a demo- project");
  app = initializeApp({ projectId: PROJECT }, "lock-account-emulator-test");
  auth = getAuth(app);
});
after(async () => { if (app) await deleteApp(app); });

const newUid = label => `${label}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Runs the real CLI with only the emulator variables (no keys), and returns { code, out }. */
function cli(...args) {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, FIREBASE_AUTH_EMULATOR_HOST: AUTH_HOST, GCLOUD_PROJECT: PROJECT };
  return new Promise(resolve => {
    execFile(process.execPath, [CLI, ...args], { env }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, out: `${stdout}${stderr}` });
    });
  });
}

/** Identity Toolkit REST calls, as a browser would make them. Returns { status, body }. */
async function identityToolkit(method, body) {
  const response = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo-api-key`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}
/** Sign in the way the app will: a custom token with `ucdavis: true` (unsigned in the emulator). */
async function signInAsStudent(uid) {
  return identityToolkit("signInWithCustomToken", { token: await auth.createCustomToken(uid, { ucdavis: true }), returnSecureToken: true });
}
async function renew(refreshToken) {
  const response = await fetch(`http://${AUTH_HOST}/securetoken.googleapis.com/v1/token?key=demo-api-key`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  return { status: response.status, body: await response.json() };
}
const errorOf = result => String(result.body?.error?.message ?? "");
const payloadOf = idToken => JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString());

test("lock: an existing signed-in account is disabled, its sessions ended, and it can't sign in or renew", async () => {
  const uid = newUid("existing");
  const session = await signInAsStudent(uid);
  assert.equal(session.status, 200);
  const startedAt = Math.floor(Date.now() / 1000);

  const run = await cli(uid);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /LOCKED: the account is disabled and its sessions were ended/);
  assert.match(run.out, new RegExp(`admins/${uid}`));

  const user = await auth.getUser(uid);
  assert.equal(user.disabled, true);
  assert.ok(Date.parse(user.tokensValidAfterTime) / 1000 >= startedAt, "tokensValidAfterTime moved forward");
  assert.equal(errorOf(await signInAsStudent(uid)), "USER_DISABLED");
  assert.equal(errorOf(await renew(session.body.refreshToken)), "USER_DISABLED");
  await assert.rejects(auth.verifyIdToken(session.body.idToken, true), { code: "auth/user-disabled" });
});

test("lock: a missing uid is created already disabled, so a saved token can't create it later", async () => {
  const uid = newUid("missing");
  const run = await cli(uid);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /didn't exist, so it was created already disabled/);
  assert.equal((await auth.getUser(uid)).disabled, true);
  assert.equal(errorOf(await signInAsStudent(uid)), "USER_DISABLED");
});

test("lock: an account deleted while the lock runs is recreated disabled on the next attempt", async () => {
  const uid = newUid("deleted");
  assert.equal((await signInAsStudent(uid)).status, 200);
  const result = await lockAccount(auth, uid, { delayMs: 0, onStep: async (step, attempt) => {
    if (step === "after-disable" && attempt === 1) await auth.deleteUser(uid);
  } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.attempts, 2);
  assert.equal(result.created, true);
  assert.equal((await auth.getUser(uid)).disabled, true);
  assert.equal(errorOf(await signInAsStudent(uid)), "USER_DISABLED");
});

test("lock: an account recreated by a sign-in while the lock runs ends up disabled", async () => {
  // Missing at first; a saved custom token recreates it just before the script creates it.
  const uid = newUid("recreated");
  const result = await lockAccount(auth, uid, { delayMs: 0, onStep: async (step, attempt) => {
    if (step === "before-create" && attempt === 1) assert.equal((await signInAsStudent(uid)).status, 200);
  } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.attempts, 2);
  assert.equal(result.created, false);
  assert.equal((await auth.getUser(uid)).disabled, true);

  // Deleted and recreated (enabled) after its sessions were ended: the read-back catches it and it tries again.
  const uid2 = newUid("replaced");
  assert.equal((await signInAsStudent(uid2)).status, 200);
  const result2 = await lockAccount(auth, uid2, { delayMs: 0, onStep: async (step, attempt) => {
    if (step === "after-revoke" && attempt === 1) { await auth.deleteUser(uid2); assert.equal((await signInAsStudent(uid2)).status, 200); }
  } });
  assert.equal(result2.ok, true, result2.reason);
  assert.equal(result2.attempts, 2);
  assert.equal((await auth.getUser(uid2)).disabled, true);
  assert.equal(errorOf(await signInAsStudent(uid2)), "USER_DISABLED");
});

test("recover: a password, email, Google link and phone added to a student's account are removed, and it stays locked", async () => {
  const uid = newUid("copied");
  const student = await signInAsStudent(uid);
  assert.equal(student.status, 200);
  // Someone with the student's session adds an email and password, and a name.
  const added = await identityToolkit("update", { idToken: student.body.idToken, email: "intruder@example.com", password: "intruder-password-1", displayName: "Intruder Name", returnSecureToken: true });
  assert.equal(added.status, 200, errorOf(added));
  // Other added methods (admin calls stand in for linking flows the emulator can't drive from REST alone).
  await auth.updateUser(uid, { providerToLink: { providerId: "google.com", uid: "google-sub-intruder" } });
  await auth.updateUser(uid, { phoneNumber: "+15555550123" });
  assert.equal((await identityToolkit("signInWithPassword", { email: "intruder@example.com", password: "intruder-password-1", returnSecureToken: true })).status, 200, "the added password works before recovery");
  const before = await auth.getUser(uid);
  assert.deepEqual(before.providerData.map(p => p.providerId).sort(), ["google.com", "password", "phone"]);

  const run = await cli(uid, "--recover");
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /Recovered, still LOCKED/);
  assert.match(run.out, /Removed sign-in methods: .*password/);
  assert.match(run.out, /Removed an email: yes/);
  assert.match(run.out, /Display name set: yes\. Photo set: no\./);
  for (const secret of ["intruder@example.com", "intruder-password-1", "Intruder Name", "+15555550123", "google-sub-intruder", "fakeHash"]) {
    assert.ok(!run.out.includes(secret), `printed ${secret}`);
  }

  const user = await auth.getUser(uid);
  assert.equal(user.disabled, true);
  assert.deepEqual(user.providerData, []);
  assert.equal(user.email, undefined);
  assert.equal(user.phoneNumber, undefined);
  assert.equal(user.passwordHash, undefined);
  const passwordAttempt = await identityToolkit("signInWithPassword", { email: "intruder@example.com", password: "intruder-password-1", returnSecureToken: true });
  assert.equal(passwordAttempt.status, 400);
  assert.notEqual(errorOf(passwordAttempt), "USER_DISABLED", "the password itself is gone, not just blocked by the lock");
  assert.equal(errorOf(await signInAsStudent(uid)), "USER_DISABLED");

  // After confirming who the person is: unlock. The student gets the same account back; the password stays gone.
  const unlock = await cli(uid, "--unlock");
  assert.equal(unlock.code, 0, unlock.out);
  assert.match(unlock.out, /Sign-in methods on the account: none\. Email on the account: no\./);
  assert.match(unlock.out, new RegExp(`restore any moderator record \\(admins/${uid}\\)`));
  assert.equal((await auth.getUser(uid)).disabled, false);
  const back = await signInAsStudent(uid);
  assert.equal(back.status, 200);
  assert.equal(payloadOf(back.body.idToken).user_id, uid);
  assert.equal(payloadOf(back.body.idToken).firebase.sign_in_provider, "custom");
  assert.equal((await identityToolkit("signInWithPassword", { email: "intruder@example.com", password: "intruder-password-1", returnSecureToken: true })).status, 400);
});

test("recover: an email added without a password is removed by the Identity Toolkit call", async t => {
  // In the emulator, unlinking "password" also clears the email, so this case is what exercises deleteAttribute EMAIL.
  const uid = newUid("email-only");
  const student = await signInAsStudent(uid);
  const added = await identityToolkit("update", { idToken: student.body.idToken, email: "someone.else@example.com", returnSecureToken: true });
  assert.equal(added.status, 200, errorOf(added));
  const before = await auth.getUser(uid);
  assert.equal(before.email, "someone.else@example.com");
  t.diagnostic(`providers listed for an email-only account in the emulator: ${before.providerData.map(p => p.providerId).join(", ") || "none"}`);

  const run = await cli(uid, "--recover");
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /Removed an email: yes/);
  assert.ok(!run.out.includes("someone.else@example.com"));
  const user = await auth.getUser(uid);
  assert.equal(user.email, undefined);
  assert.deepEqual(user.providerData, []);
  assert.equal(user.disabled, true);
});

test("the CLI refuses a non-demo project even with the emulator set", async () => {
  const run = await cli(newUid("x"), "--project", "aggie-furniture-plus");
  assert.equal(run.code, 1);
  assert.match(run.out, /isn't a demo- project/);
});

test("emulator limits (recorded, not asserted): what ending sessions does here", async t => {
  const uid = newUid("limits");
  const session = await signInAsStudent(uid);
  assert.equal((await cli(uid)).code, 0);
  assert.equal((await cli(uid, "--unlock")).code, 0);
  const renewed = await renew(session.body.refreshToken);
  t.diagnostic(`refresh token issued before lock + unlock: ${renewed.status === 200 ? "STILL RENEWS in the emulator (real Firebase should refuse it: TOKEN_EXPIRED)" : `refused (${errorOf(renewed)})`}`);
  const revokedCheck = await auth.verifyIdToken(session.body.idToken, true).then(() => "accepted", error => error.code);
  t.diagnostic(`firebase-admin verifyIdToken(checkRevoked) on the pre-lock ID token: ${revokedCheck}`);
});
