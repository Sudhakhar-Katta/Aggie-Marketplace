import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { afterEach, beforeEach, test } from "node:test";

// Runs the real route handler with stand-ins for Firebase Admin and Resend.
const stubs: Record<string, string> = {
  "resend": "data:text/javascript,export class Resend { emails = { send: email => globalThis.sendStub(email) } }",
  "@/lib/firebase-admin": "data:text/javascript,export const adminServices = () => globalThis.adminStub",
  "@/lib/domain": new URL("../src/lib/domain.ts", import.meta.url).href,
};
registerHooks({ resolve: (specifier, context, next) => stubs[specifier]?.startsWith("data:") ? { url: stubs[specifier], shortCircuit: true } : next(stubs[specifier] ?? specifier, context) });
const { POST } = await import("../src/app/api/auth/send-verification/route.ts");

const LINK = "https://example.test/__/auth/action?mode=verifyEmail&oobCode=abc";
let account: { email: string; emailVerified: boolean };
let cooldown: { lastSentAt: number } | undefined;
let sent: { to: string; html: string; text: string }[];
let sendResult: () => Promise<{ error: { name: string; message: string } | null }>;
const env = { ...process.env }, log = console.error;

beforeEach(() => {
  account = { email: "aggie@ucdavis.edu", emailVerified: false };
  cooldown = undefined; sent = [];
  sendResult = async () => ({ error: null });
  const ref = { delete: async () => { cooldown = undefined; } };
  Object.assign(globalThis, {
    sendStub: (email: (typeof sent)[number]) => { sent.push(email); return sendResult(); },
    adminStub: {
      auth: { verifyIdToken: async (token: string) => { if (token !== "good") throw new Error("bad token"); return { uid: "u1" }; }, getUser: async () => account, generateEmailVerificationLink: async () => LINK },
      db: { doc: () => ref, runTransaction: (run: (tx: object) => unknown) => run({ get: async () => ({ get: () => cooldown?.lastSentAt }), set: (_: unknown, value: { lastSentAt: number }) => { cooldown = value; } }) },
    },
  });
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  process.env.RESEND_API_KEY = "test-key"; process.env.RESEND_FROM_EMAIL = "Test <test@example.test>";
  console.error = () => {};
});
afterEach(() => { process.env = { ...env }; console.error = log; });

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
  cooldown!.lastSentAt -= 60_000;
  assert.equal((await post()).status, 200);
  assert.equal(sent.length, 2);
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
  assert.equal(cooldown, undefined);
});

test("a failed send can be retried right away instead of hitting the cooldown", async () => {
  for (const failure of [async () => ({ error: { name: "validation_error", message: "domain not verified" } }), async () => { throw new Error("network"); }]) {
    sendResult = failure;
    assert.equal((await post()).status, 502);
    assert.equal(cooldown, undefined);
  }
  sendResult = async () => ({ error: null });
  assert.equal((await post()).status, 200);
});

test("bad tokens, other domains and verified accounts never get an email", async () => {
  assert.equal((await post("bad")).status, 401);
  account = { email: "someone@gmail.com", emailVerified: false };
  assert.equal((await post()).status, 403);
  account = { email: "aggie@ucdavis.edu", emailVerified: true };
  assert.equal((await post()).status, 409);
  assert.equal(sent.length, 0);
});
