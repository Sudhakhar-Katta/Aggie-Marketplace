// Unit tests for scripts/lib/lock-account.mjs with a fake firebase-admin Auth (no emulator, no network).
import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmLive, lockAccount, parseArgs, recoverAccount, run, targetError, unlockAccount } from "../scripts/lib/lock-account.mjs";

const EMULATOR_ENV = { FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:1", GCLOUD_PROJECT: "demo-aggie-furniture-plus" };
const noSleep = { sleep: async () => {} };
const authError = code => Object.assign(new Error(`${code}: secret-token-text`), { code });

/** A tiny in-memory stand-in for firebase-admin Auth. Records every call. */
function fakeAuth(users = {}) {
  const store = new Map(Object.entries(users).map(([uid, user]) => [uid, { uid, disabled: false, providerData: [], ...user }]));
  const calls = [];
  const need = uid => { const user = store.get(uid); if (!user) throw authError("auth/user-not-found"); return user; };
  const auth = {
    store, calls,
    async updateUser(uid, props) {
      calls.push(["updateUser", uid, props]);
      const user = need(uid);
      if ("disabled" in props) user.disabled = props.disabled;
      if (props.providersToUnlink) {
        user.providerData = user.providerData.filter(p => !props.providersToUnlink.includes(p.providerId));
        if (props.providersToUnlink.includes("phone")) delete user.phoneNumber;
      }
    },
    async createUser(props) {
      calls.push(["createUser", props.uid, props]);
      if (store.has(props.uid)) throw authError("auth/uid-already-exists");
      store.set(props.uid, { providerData: [], ...props });
    },
    async revokeRefreshTokens(uid) {
      calls.push(["revokeRefreshTokens", uid]);
      need(uid).tokensValidAfterTime = new Date(Math.floor(Date.now() / 1000) * 1000).toUTCString();
    },
    async getUser(uid) { calls.push(["getUser", uid]); return structuredClone(need(uid)); },
    /** Stand-in for the Identity Toolkit deleteAttribute EMAIL/PASSWORD call. */
    async deleteEmailAndPassword(uid) { calls.push(["deleteEmailAndPassword", uid]); const user = need(uid); delete user.email; delete user.passwordHash; },
  };
  return auth;
}
const signedInStudent = () => ({ tokensValidAfterTime: new Date(0).toUTCString() });
const withAddedMethods = () => ({
  ...signedInStudent(), email: "attacker@example.com", phoneNumber: "+15555550100", passwordHash: "fakeHash:password=hunter2",
  displayName: "Someone", providerData: [{ providerId: "password" }, { providerId: "google.com" }, { providerId: "phone" }],
});

test("parseArgs accepts a uid with one mode and an optional project", () => {
  assert.deepEqual(parseArgs(["abc-123_X"]), { uid: "abc-123_X", mode: "lock", live: false, project: undefined });
  assert.equal(parseArgs(["u1", "--recover"]).mode, "recover");
  assert.equal(parseArgs(["--unlock", "u1"]).mode, "unlock");
  assert.deepEqual(parseArgs(["u1", "--live", "--project", "p"]), { uid: "u1", mode: "lock", live: true, project: "p" });
  assert.equal(parseArgs(["u1", "--project=p"]).project, "p");
  assert.equal(parseArgs(["x".repeat(128)]).uid.length, 128);
});

test("parseArgs rejects bad uids and option mistakes", () => {
  for (const argv of [[], ["a", "b"], ["u1", "--recover", "--unlock"], ["u1", "--project"], ["u1", "--project", "--live"],
    ["u1", "--force"], ["x".repeat(129)], ["has space"], ["a/b"], ["a.b"], ["é"], ["a@ucdavis.edu"]]) {
    assert.ok("error" in parseArgs(argv), JSON.stringify(argv));
  }
});

test("without --live it only targets the Auth emulator and a demo- project", () => {
  const args = parseArgs(["u1"]);
  assert.match(targetError(args, {}), /FIREBASE_AUTH_EMULATOR_HOST is not set/);
  assert.match(targetError(args, { FIRESTORE_EMULATOR_HOST: "127.0.0.1:1" }), /FIREBASE_AUTH_EMULATOR_HOST is not set/);
  assert.equal(targetError(args, { FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:1" }), null); // default demo project
  assert.equal(targetError(args, EMULATOR_ENV), null);
  assert.match(targetError(args, { ...EMULATOR_ENV, GCLOUD_PROJECT: "aggie-furniture-plus" }), /isn't a demo- project/);
  assert.match(targetError(parseArgs(["u1", "--project", "aggie-furniture-plus"]), EMULATOR_ENV), /isn't a demo- project/);
  assert.match(targetError(parseArgs(["u1", "--project", "login-test-516412"]), EMULATOR_ENV), /isn't a demo- project/);
});

test("downloaded keys are refused in every mode", () => {
  for (const name of ["GOOGLE_APPLICATION_CREDENTIALS", "FIREBASE_ADMIN_PRIVATE_KEY", "FIREBASE_ADMIN_CLIENT_EMAIL"]) {
    assert.match(targetError(parseArgs(["u1"]), { ...EMULATOR_ENV, [name]: "x" }), new RegExp(`${name} is set`));
    assert.match(targetError(parseArgs(["u1", "--live", "--project", "real"]), { [name]: "x" }), /never uses downloaded keys/);
  }
  // Blank values (as scripts/dev-local.mjs sets them) don't count.
  assert.equal(targetError(parseArgs(["u1"]), { ...EMULATOR_ENV, FIREBASE_ADMIN_PRIVATE_KEY: "" }), null);
});

test("--live needs --project and no emulator variables", () => {
  assert.match(targetError(parseArgs(["u1", "--live"]), {}), /needs --project/);
  for (const name of ["FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"]) {
    assert.match(targetError(parseArgs(["u1", "--live", "--project", "real"]), { [name]: "127.0.0.1:1" }), new RegExp(`while ${name} is set`));
  }
  assert.equal(targetError(parseArgs(["u1", "--live", "--project", "real"]), {}), null);
});

test("confirmLive needs a TTY and the exact project id, then the exact uid", async () => {
  const lines = [];
  const answers = list => { const queue = [...list]; return async () => queue.shift() ?? ""; };
  const base = { projectId: "real-project", uid: "u1", mode: "lock", print: line => lines.push(line) };
  assert.equal(await confirmLive({ ...base, isTTY: false, ask: answers(["real-project", "u1"]) }), false);
  assert.equal(await confirmLive({ ...base, isTTY: true, ask: answers(["real-projec", "u1"]) }), false);
  assert.equal(await confirmLive({ ...base, isTTY: true, ask: answers(["real-project ", "u1"]) }), false);
  assert.equal(await confirmLive({ ...base, isTTY: true, ask: answers(["real-project", "U1"]) }), false);
  assert.equal(await confirmLive({ ...base, isTTY: true, ask: answers(["real-project", "u1"]) }), true);
  assert.ok(lines.some(line => line.includes("real-project") && line.includes("u1")), "shows the project and uid first");
});

test("run never connects when refused or not confirmed", async () => {
  let connects = 0;
  const connect = async () => { connects++; return { auth: fakeAuth() }; };
  const quiet = { print: () => {}, connect, retry: noSleep };
  assert.equal(await run({ ...quiet, argv: ["u1"], env: {} }), 1);
  assert.equal(await run({ ...quiet, argv: ["bad uid"], env: EMULATOR_ENV }), 2);
  assert.equal(await run({ ...quiet, argv: ["u1", "--live", "--project", "real"], env: {}, isTTY: false, ask: async () => "real" }), 1);
  assert.equal(await run({ ...quiet, argv: ["u1", "--live", "--project", "real"], env: {}, isTTY: true, ask: async () => "real" }), 1); // uid typed wrong
  assert.equal(await run({ ...quiet, argv: ["u1", "--live", "--project", "real"], env: EMULATOR_ENV, isTTY: true, ask: async () => "real" }), 1);
  assert.equal(connects, 0);
  const typed = ["real", "u1"];
  let target;
  const exit = await run({ argv: ["u1", "--live", "--project", "real"], env: {}, isTTY: true, ask: async () => typed.shift(), print: () => {},
    connect: async options => { target = options; return { auth: fakeAuth() }; }, retry: noSleep });
  assert.equal(exit, 0);
  assert.deepEqual({ projectId: target.projectId, live: target.live }, { projectId: "real", live: true });
});

test("lock disables an existing account and ends its sessions, without stripping anything", async () => {
  const auth = fakeAuth({ u1: withAddedMethods() });
  const result = await lockAccount(auth, "u1", noSleep);
  assert.equal(result.ok, true);
  assert.equal(result.created, false);
  assert.equal(result.attempts, 1);
  const user = auth.store.get("u1");
  assert.equal(user.disabled, true);
  assert.ok(Date.parse(user.tokensValidAfterTime) > 0);
  assert.equal(user.email, "attacker@example.com", "a plain lock never strips methods");
  assert.equal(user.providerData.length, 3);
  assert.deepEqual(auth.calls.map(call => call[0]), ["updateUser", "revokeRefreshTokens", "getUser"]);
});

test("lock creates a missing account already disabled", async () => {
  const auth = fakeAuth();
  const result = await lockAccount(auth, "ghost", noSleep);
  assert.equal(result.ok, true);
  assert.equal(result.created, true);
  assert.deepEqual(auth.calls.find(call => call[0] === "createUser")[2], { uid: "ghost", disabled: true });
  assert.equal(auth.store.get("ghost").disabled, true);
});

test("lock retries from the top when the account is deleted while it runs", async () => {
  const auth = fakeAuth({ u1: signedInStudent() });
  const result = await lockAccount(auth, "u1", { ...noSleep, onStep: async (step, attempt) => {
    if (step === "after-disable" && attempt === 1) auth.store.delete("u1");
  } });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 2);
  assert.equal(result.created, true, "the second pass recreated it disabled");
  assert.equal(auth.store.get("u1").disabled, true);
});

test("lock retries when the missing account is recreated before it can be created", async () => {
  const auth = fakeAuth();
  const result = await lockAccount(auth, "u1", { ...noSleep, onStep: async (step, attempt) => {
    if (step === "before-create" && attempt === 1) auth.store.set("u1", { uid: "u1", disabled: false, providerData: [] });
  } });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 2);
  assert.equal(result.created, false);
  assert.equal(auth.store.get("u1").disabled, true);
});

test("lock retries when the account is replaced by an enabled one after its sessions were ended", async () => {
  const auth = fakeAuth({ u1: signedInStudent() });
  const result = await lockAccount(auth, "u1", { ...noSleep, onStep: async (step, attempt) => {
    if (step === "after-revoke" && attempt === 1) auth.store.set("u1", { uid: "u1", disabled: false, providerData: [], tokensValidAfterTime: new Date().toUTCString() });
  } });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 2);
  assert.equal(auth.store.get("u1").disabled, true);
});

test("lock gives up after a bounded number of attempts and run exits non-zero", async () => {
  const auth = fakeAuth({ u1: signedInStudent() });
  const deleteEveryTime = async step => { if (step === "after-disable") auth.store.delete("u1"); };
  const result = await lockAccount(auth, "u1", { ...noSleep, maxAttempts: 3, onStep: deleteEveryTime });
  assert.deepEqual({ ok: result.ok, attempts: result.attempts }, { ok: false, attempts: 3 });
  assert.match(result.reason, /gave up after 3 attempts/);

  const lines = [];
  const exit = await run({ argv: ["u1"], env: EMULATOR_ENV, print: line => lines.push(line),
    connect: async () => ({ auth }), retry: { ...noSleep, onStep: deleteEveryTime } });
  assert.equal(exit, 1);
  assert.match(lines.join("\n"), /FAILED after 5 attempt\(s\).*may NOT be locked/);
});

test("lock doesn't report success unless sessions were really ended", async () => {
  const auth = fakeAuth({ u1: signedInStudent() });
  auth.revokeRefreshTokens = async () => {}; // pretends to work but changes nothing
  const result = await lockAccount(auth, "u1", { ...noSleep, maxAttempts: 2 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /sessions weren't ended/);
});

test("other errors stop at once and print only the error code", async () => {
  const auth = fakeAuth({ u1: signedInStudent() });
  auth.updateUser = async () => { throw authError("auth/insufficient-permission"); };
  const lines = [];
  const exit = await run({ argv: ["u1"], env: EMULATOR_ENV, print: line => lines.push(line), connect: async () => ({ auth }), retry: noSleep });
  assert.equal(exit, 1);
  const output = lines.join("\n");
  assert.match(output, /auth\/insufficient-permission/);
  assert.doesNotMatch(output, /secret-token-text/);
});

test("recover locks, removes every added sign-in method and the email, confirms, and stays locked", async () => {
  const auth = fakeAuth({ u1: withAddedMethods() });
  const lines = [];
  const exit = await run({ argv: ["u1", "--recover"], env: EMULATOR_ENV, print: line => lines.push(line),
    connect: async () => ({ auth, deleteEmailAndPassword: auth.deleteEmailAndPassword }), retry: noSleep });
  assert.equal(exit, 0);
  const user = auth.store.get("u1");
  assert.equal(user.disabled, true);
  assert.deepEqual(user.providerData, []);
  assert.equal(user.email, undefined);
  assert.equal(user.phoneNumber, undefined);
  assert.equal(user.passwordHash, undefined);
  const names = auth.calls.map(call => call[0]);
  assert.ok(names.indexOf("updateUser") < names.indexOf("deleteEmailAndPassword"), "locked before stripping");
  assert.deepEqual(auth.calls.find(call => call[2]?.providersToUnlink)[2].providersToUnlink, ["password", "google.com", "phone"]);
  assert.equal(names.filter(name => name === "revokeRefreshTokens").length, 2, "sessions ended again after stripping");
  const output = lines.join("\n");
  assert.match(output, /Display name set: yes\. Photo set: no\./);
  assert.match(output, /still LOCKED/);
  for (const secret of ["attacker@example.com", "+15555550100", "hunter2", "Someone"]) assert.ok(!output.includes(secret), secret);
});

test("recover fails if the email or a method is still there when read back", async () => {
  const auth = fakeAuth({ u1: withAddedMethods() });
  const result = await recoverAccount(auth, "u1", { ...noSleep, maxAttempts: 2, deleteEmailAndPassword: async () => {} });
  assert.equal(result.ok, false);
  assert.match(result.reason, /still has an email, a password/);
  assert.equal(auth.store.get("u1").disabled, true, "still locked");
});

test("recover retries from the top if the account is deleted while methods are removed", async () => {
  const auth = fakeAuth({ u1: withAddedMethods() });
  const result = await recoverAccount(auth, "u1", { ...noSleep, deleteEmailAndPassword: auth.deleteEmailAndPassword,
    onStep: async (step, attempt) => { if (step === "before-strip" && attempt === 1) auth.store.delete("u1"); } });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 2);
  assert.equal(result.created, true);
  assert.deepEqual(auth.store.get("u1").providerData, []);
  assert.equal(auth.store.get("u1").disabled, true);
});

test("unlock ends sessions before enabling and never creates a missing account", async () => {
  const auth = fakeAuth({ u1: { ...signedInStudent(), disabled: true } });
  const result = await unlockAccount(auth, "u1");
  assert.equal(result.ok, true);
  assert.deepEqual(auth.calls.map(call => call[0]), ["revokeRefreshTokens", "updateUser", "getUser"]);
  assert.equal(auth.store.get("u1").disabled, false);
  const missing = fakeAuth();
  const failed = await unlockAccount(missing, "ghost");
  assert.equal(failed.ok, false);
  assert.ok(!missing.calls.some(call => call[0] === "createUser"));
});

test("unlock prints the moderator-record reminder", async () => {
  const auth = fakeAuth({ u1: { ...signedInStudent(), disabled: true } });
  const lines = [];
  assert.equal(await run({ argv: ["u1", "--unlock"], env: EMULATOR_ENV, print: line => lines.push(line), connect: async () => ({ auth }) }), 0);
  assert.match(lines.join("\n"), /restore any moderator record \(admins\/u1\)/);
});
