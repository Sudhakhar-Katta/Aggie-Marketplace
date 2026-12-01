import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { afterEach, beforeEach, mock, test } from "node:test";
import { FieldValue } from "firebase-admin/firestore";

// Runs the real route handler with stand-ins for Firebase Admin, Firestore and Resend.
const stubs: Record<string, string> = {
  "resend": "data:text/javascript,export class Resend { emails = { send: email => globalThis.sendStub(email) } }",
  "@/lib/firebase-admin": "data:text/javascript,export const adminServices = () => globalThis.adminStub",
  "@/lib/domain": new URL("../src/lib/domain.ts", import.meta.url).href,
};
registerHooks({ resolve: (specifier, context, next) => stubs[specifier]?.startsWith("data:") ? { url: stubs[specifier], shortCircuit: true } : next(stubs[specifier] ?? specifier, context) });
const { POST } = await import("../src/app/api/auth/send-verification/route.ts");

type Data = Record<string, unknown>;
type SendResult = { error: { name: string; message: string; statusCode: number | null } | null };
const LINK = "https://example.test/__/auth/action?mode=verifyEmail&oobCode=abc";
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
let account: { email: string; emailVerified: boolean };
let uid: string;
let store: Map<string, Data>;
let sent: { to: string; html: string; text: string }[];
let sendResult: () => Promise<SendResult>;
const env = { ...process.env }, log = console.error;
const refused = (name: string, statusCode: number | null) => async () => ({ error: { name, message: "refused", statusCode } });

function fakeDb() {
  const ref = (path: string) => ({
    path,
    delete: async () => { store.delete(path); },
    update: async (value: { count: FieldValue }) => {
      assert.ok(value.count.isEqual(FieldValue.increment(-1)));
      store.set(path, { ...store.get(path), count: (store.get(path)!.count as number) - 1 });
    },
  });
  const snapshot = ({ path }: { path: string }) => ({ get: (field: string) => store.get(path)?.[field] });
  return {
    doc: ref,
    collection: (name: string) => ({ doc: (id: string) => ref(`${name}/${id}`) }),
    runTransaction: (run: (tx: object) => unknown) => run({
      get: async (target: { path: string }) => snapshot(target),
      getAll: async (...targets: { path: string }[]) => targets.map(snapshot),
      set: ({ path }: { path: string }, value: Data) => { store.set(path, value); },
    }),
  };
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 1, 8) });
  account = { email: "aggie@ucdavis.edu", emailVerified: false };
  uid = "u1"; store = new Map(); sent = [];
  sendResult = async () => ({ error: null });
  Object.assign(globalThis, {
    sendStub: (email: (typeof sent)[number]) => { sent.push(email); return sendResult(); },
    adminStub: {
      auth: {
        verifyIdToken: async (token: string, checkRevoked?: boolean) => {
          if (token === "bad" || (token === "revoked" && checkRevoked)) throw new Error("bad token");
          return { uid };
        },
        getUser: async () => account,
        generateEmailVerificationLink: async () => LINK,
      },
      db: fakeDb(),
    },
  });
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  process.env.RESEND_API_KEY = "test-key"; process.env.RESEND_FROM_EMAIL = "Test <test@example.test>";
  console.error = () => {};
});
afterEach(() => { mock.timers.reset(); process.env = { ...env }; console.error = log; });

async function post(token = "good") {
  const response = await POST(new Request("http://localhost/api/auth/send-verification", { method: "POST", headers: { Authorization: `Bearer ${token}` } }));
  return { status: response.status, error: (await response.json()).error as string | undefined };
}

test("sends the link once, then enforces the 60-second cooldown", async () => {
  assert.equal((await post()).status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "aggie@ucdavis.edu");
  assert.ok(sent[0].text.includes(LINK) && sent[0].html.includes(LINK.replace("&", "&amp;")));
  assert.equal((await post()).status, 429);
  mock.timers.tick(MINUTE);
  assert.equal((await post()).status, 200);
  assert.equal(sent.length, 2);
});

test("one address gets at most 5 emails a day, even if its account is deleted and recreated", async () => {
  for (let i = 0; i < 5; i++) { uid = `recreated-${i}`; assert.equal((await post()).status, 200); mock.timers.tick(MINUTE); }
  uid = "recreated-again"; account.email = "Aggie+2@UCDavis.edu";
  const { status, error } = await post();
  assert.equal(status, 429);
  assert.match(error!, /this address today.*tomorrow/);
  assert.equal(sent.length, 5);
  mock.timers.tick(DAY);
  assert.equal((await post()).status, 200);
});

test("the whole site sends at most 90 emails a day", async () => {
  const signUp = (i: number) => { uid = `u${i}`; account = { email: `student${i}@ucdavis.edu`, emailVerified: false }; return post(); };
  for (let i = 0; i < 90; i++) assert.equal((await signUp(i)).status, 200, `send ${i + 1}`);
  const { status, error } = await signUp(90);
  assert.equal(status, 429);
  assert.match(error!, /Your account is saved.*tomorrow/);
  assert.equal(sent.length, 90);
  mock.timers.tick(DAY);
  assert.equal((await signUp(90)).status, 200);
});

test("missing Resend settings give a clear error and don't start the cooldown", async () => {
  for (const name of ["RESEND_API_KEY", "RESEND_FROM_EMAIL"]) {
    process.env.RESEND_API_KEY = "test-key"; process.env.RESEND_FROM_EMAIL = "Test <test@example.test>";
    delete process.env[name];
    const { status, error } = await post();
    assert.equal(status, 503, name);
    assert.match(error!, /aren't set up yet.*Your account is saved/);
  }
  assert.equal(sent.length, 0);
  assert.equal(store.size, 0);
});

test("a bad key or unverified domain is reported as a setup problem, not as try again shortly", async () => {
  for (const [name, statusCode] of [["validation_error", 401], ["validation_error", 403], ["restricted_api_key", 403]] as const) {
    sendResult = refused(name, statusCode);
    const { status, error } = await post();
    assert.equal(status, 503, `${name} ${statusCode}`);
    assert.match(error!, /aren't set up yet/);
    mock.timers.tick(MINUTE);
  }
});

test("a failed send waits out the cooldown but doesn't use up the day's emails", async () => {
  for (const failure of [refused("application_error", null), refused("internal_server_error", 500), refused("daily_quota_exceeded", 429), async () => { throw new Error("network"); }, refused("validation_error", 403), refused("application_error", 500)]) {
    sendResult = failure;
    assert.ok((await post()).status >= 502);
    const attempts = sent.length;
    const retry = await post();
    assert.equal(retry.status, 429);
    assert.doesNotMatch(retry.error!, /we('ve)?( already)? sent/i);
    assert.equal(sent.length, attempts, "an instant retry must not reach Resend");
    mock.timers.tick(MINUTE);
  }
  sendResult = async () => ({ error: null });
  for (let i = 0; i < 5; i++) { assert.equal((await post()).status, 200); mock.timers.tick(MINUTE); }
});

test("a second request during a send never claims an email went out, because that send can still fail", async () => {
  let failSend = () => {};
  sendResult = () => new Promise(resolve => { failSend = () => resolve({ error: { name: "application_error", message: "down", statusCode: 500 } }); });
  const first = post();
  while (!sent.length) await new Promise(resolve => setImmediate(resolve));
  const second = await post();
  failSend();
  assert.equal((await first).status, 502);
  assert.equal(second.status, 429);
  assert.match(second.error!, /requested in the last minute/);
  assert.doesNotMatch(second.error!, /we('ve)?( already)? sent/i);
});

test("bad or revoked tokens, other domains and verified accounts never get an email", async () => {
  assert.equal((await post("bad")).status, 401);
  assert.equal((await post("revoked")).status, 401);
  account = { email: "someone@gmail.com", emailVerified: false };
  assert.equal((await post()).status, 403);
  account = { email: "aggie@ucdavis.edu", emailVerified: true };
  assert.equal((await post()).status, 409);
  assert.equal(sent.length, 0);
});
