import assert from "node:assert/strict";
import test from "node:test";
import { hasUcDavisAccess } from "../src/lib/access.ts";
import { checkGoogleClaims, configuredClientId, isValidAccountId, MAX_BODY_BYTES, parseCredential, readLimitedText } from "../src/lib/google-signin.ts";
import { exchangeErrorMessage } from "../src/lib/google-identity.ts";
import { emulatorCustomToken } from "../src/lib/emulator-sign-in.ts";

const custom = { sign_in_provider: "custom" };

test("hasUcDavisAccess needs both a custom-token sign-in and the boolean mark", () => {
  assert.equal(hasUcDavisAccess({ firebase: custom, ucdavis: true }), true);
  for (const token of [
    null, undefined, {}, { ucdavis: true }, { firebase: null, ucdavis: true }, { firebase: custom },
    { firebase: custom, ucdavis: false }, { firebase: custom, ucdavis: "true" }, { firebase: custom, ucdavis: 1 },
    { firebase: { sign_in_provider: "password" }, ucdavis: true },
    { firebase: { sign_in_provider: "google.com" }, ucdavis: true },
    { firebase: { sign_in_provider: "anonymous" }, ucdavis: true },
    { firebase: { sign_in_provider: "Custom" }, ucdavis: true },
  ]) assert.equal(hasUcDavisAccess(token as never), false, JSON.stringify(token));
});

test("an email in the token never grants access", () => {
  assert.equal(hasUcDavisAccess({ firebase: { sign_in_provider: "password" }, email: "student@ucdavis.edu", email_verified: true } as never), false);
  assert.equal(hasUcDavisAccess({ firebase: custom, email: "student@ucdavis.edu", email_verified: true } as never), false);
});

const good = { sub: "109876543210987654321", email: "aggie@ucdavis.edu", email_verified: true, hd: "ucdavis.edu" };

test("checkGoogleClaims accepts a verified ucdavis.edu Workspace account", () => {
  assert.deepEqual(checkGoogleClaims(good), { ok: true, sub: good.sub, email: good.email });
  assert.deepEqual(checkGoogleClaims({ ...good, email: "First.Last@ucdavis.edu" }), { ok: true, sub: good.sub, email: "First.Last@ucdavis.edu" });
});

test("checkGoogleClaims refuses unverified, wrong-domain, look-alike and malformed claims", () => {
  const reason = (claims: unknown) => { const result = checkGoogleClaims(claims); return result.ok ? "ok" : result.reason; };
  assert.equal(reason({ ...good, email_verified: false }), "email-not-verified");
  assert.equal(reason({ ...good, email_verified: "true" }), "email-not-verified");
  assert.equal(reason({ ...good, email_verified: undefined }), "email-not-verified");
  assert.equal(reason({ ...good, hd: undefined }), "wrong-domain");
  assert.equal(reason({ ...good, hd: "berkeley.edu" }), "wrong-domain");
  assert.equal(reason({ ...good, hd: "UCDAVIS.EDU" }), "wrong-domain");
  assert.equal(reason({ ...good, hd: "alumni.ucdavis.edu" }), "wrong-domain");
  for (const email of ["aggie@UCDAVIS.EDU", "aggie@UCDavis.edu", "aggie@ucdavis.edu.evil.com", "aggie@evilucdavis.edu", "aggie@alumni.ucdavis.edu", "aggie@gmail.com", " aggie@ucdavis.edu", "aggie@ucdavis.edu ", "a b@ucdavis.edu", "@ucdavis.edu", "", 42]) {
    assert.equal(reason({ ...good, email }), "wrong-email", String(email));
  }
  for (const sub of [undefined, "", "a/b", "../x", "x".repeat(256), 123]) assert.equal(reason({ ...good, sub }), "bad-subject", String(sub));
  assert.equal(reason(null), "email-not-verified");
  assert.equal(reason("token"), "email-not-verified");
});

test("lookup record account IDs must be plain IDs", () => {
  assert.equal(isValidAccountId("Abc_123-xyz"), true);
  assert.equal(isValidAccountId("a".repeat(128)), true);
  for (const uid of [undefined, null, "", "a/b", "a".repeat(129), 7, { uid: "x" }, "has space"]) assert.equal(isValidAccountId(uid), false, String(uid));
});

test("configuredClientId treats a missing or blank client ID as unset", () => {
  assert.equal(configuredClientId(undefined), null);
  assert.equal(configuredClientId(""), null);
  assert.equal(configuredClientId("   "), null);
  assert.equal(configuredClientId(" 123-abc.apps.googleusercontent.com "), "123-abc.apps.googleusercontent.com");
});

test("parseCredential only takes a non-empty string credential of sane length", () => {
  assert.equal(parseCredential('{"credential":"a.b.c"}'), "a.b.c");
  for (const text of ["", "not json", "null", "[]", '{"credential":""}', '{"credential":5}', '{"token":"a.b.c"}', JSON.stringify({ credential: "x".repeat(4097) })]) assert.equal(parseCredential(text), null, text);
});

test("readLimitedText stops at the limit, with or without a declared length", async () => {
  const small = new Request("http://x/", { method: "POST", body: '{"credential":"a"}' });
  assert.equal(await readLimitedText(small), '{"credential":"a"}');
  const declared = new Request("http://x/", { method: "POST", body: "x", headers: { "content-length": String(MAX_BODY_BYTES + 1) } });
  assert.equal(await readLimitedText(declared), null);
  let pulled = 0;
  const stream = new ReadableStream({ pull(controller) { pulled += 1; controller.enqueue(new Uint8Array(4096)); if (pulled > 100) controller.close(); } });
  const streamed = new Request("http://x/", { method: "POST", body: stream, duplex: "half" } as RequestInit);
  assert.equal(await readLimitedText(streamed), null);
  assert.ok(pulled < 10, `stopped early (${pulled} chunks read)`);
});

test("the emulator test token carries the same mark as the server and no signature", () => {
  const token = emulatorCustomToken("test-abc", 1000);
  const [header, payload, signature] = token.split(".");
  assert.equal(signature, "");
  const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  assert.deepEqual(decode(header), { alg: "none", typ: "JWT" });
  const body = decode(payload);
  assert.equal(body.uid, "test-abc");
  assert.deepEqual(body.claims, { ucdavis: true });
  assert.equal(body.exp - body.iat, 3600);
});

test("exchange errors map to plain messages by status", () => {
  assert.match(exchangeErrorMessage(403), /UC Davis Google account/);
  assert.match(exchangeErrorMessage(401), /couldn't confirm/);
  assert.equal(exchangeErrorMessage(503, "Sign-in is unavailable right now."), "Sign-in is unavailable right now.");
  assert.match(exchangeErrorMessage(500), /unavailable/);
});
