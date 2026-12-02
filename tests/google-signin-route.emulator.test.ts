// POST /api/auth/google, end to end against the Firestore and Auth emulators, with real RSA-signed test proofs.
// Only Google's key download is replaced: the real OAuth2Client fetches our test public key from a local server.
// Run: firebase emulators:exec --project demo-aggie-furniture-plus --only auth,firestore "npm run test:signin:emulator"
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { OAuth2Client } from "google-auth-library";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { createGoogleSignInHandler, type GoogleSignInDeps } from "../src/lib/google-signin-server.ts";
import { GOOGLE_ACCOUNTS } from "../src/lib/google-signin.ts";
import { hasUcDavisAccess } from "../src/lib/access.ts";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, "Run inside `firebase emulators:exec --only auth,firestore`.");
const projectId = "demo-aggie-furniture-plus";
const CLIENT_ID = "1234567890-test.apps.googleusercontent.com";
const KID = "test-key-1";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PUBLIC_PEM = publicKey.export({ type: "spki", format: "pem" }).toString();

// --- Google's key endpoint, replaced by a local server -------------------------------------------------------
let keyRequests = 0;
let keyStatus = 200;
let keyServer: Server;
let keyUrl = "";

// --- Real RS256 proofs ------------------------------------------------------------------------------------------
const b64 = (value: object | string) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
function sign(claims: Record<string, unknown>, options: { key?: typeof privateKey; kid?: string; alg?: string } = {}) {
  const header = b64({ alg: options.alg ?? "RS256", kid: options.kid ?? KID, typ: "JWT" });
  const body = b64(claims);
  const signer = createSign("RSA-SHA256"); signer.update(`${header}.${body}`);
  return `${header}.${body}.${signer.sign(options.key ?? privateKey).toString("base64url")}`;
}
const nowSeconds = () => Math.floor(Date.now() / 1000);
let counter = 0;
const newSub = () => `1${Date.now()}${String(counter++).padStart(4, "0")}`;
function proof(over: Record<string, unknown> = {}) {
  const sub = (over.sub as string) ?? newSub();
  return sign({ iss: "https://accounts.google.com", aud: CLIENT_ID, azp: CLIENT_ID, sub, email: `aggie${sub.slice(-6)}@ucdavis.edu`, email_verified: true, hd: "ucdavis.edu", iat: nowSeconds() - 10, exp: nowSeconds() + 3600, ...over });
}

// --- The handler under test ---------------------------------------------------------------------------------------
let app: App;
let db: Firestore;
const logs: string[] = [];
const log = { info: (m: string) => logs.push(m), warn: (m: string) => logs.push(m) };
let oauthClient: OAuth2Client;
const services = () => ({ db, auth: getAuth(app) });
function handler(over: Partial<GoogleSignInDeps> = {}) {
  return createGoogleSignInHandler({ oauthClient, clientId: () => CLIENT_ID, services, log, ...over });
}
const sensitive: string[] = [];
async function call(credential: unknown, over: Partial<GoogleSignInDeps> = {}, init: RequestInit = {}) {
  if (typeof credential === "string") sensitive.push(credential);
  const response = await handler(over)(new Request("http://localhost/api/auth/google", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credential }), ...init,
  }));
  const body = await response.json();
  if (typeof body.token === "string") sensitive.push(body.token);
  return { status: response.status, cache: response.headers.get("cache-control"), body };
}
const decodeToken = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
const subOf = (credential: string) => decodeToken(credential).sub as string;
const emailOf = (credential: string) => decodeToken(credential).email as string;

before(async () => {
  keyServer = createServer((req, res) => {
    keyRequests += 1;
    if (keyStatus !== 200) { res.writeHead(keyStatus).end("unavailable"); return; }
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" }).end(JSON.stringify({ [KID]: PUBLIC_PEM }));
  });
  await new Promise<void>(resolve => keyServer.listen(0, "127.0.0.1", resolve));
  const address = keyServer.address();
  keyUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/oauth2/v1/certs`;
  oauthClient = new OAuth2Client({ endpoints: { oauth2FederatedSignonPemCertsUrl: keyUrl } });
  app = initializeApp({ projectId }, `route-test-${randomUUID()}`);
  db = getFirestore(app);
});
after(async () => {
  await new Promise(resolve => keyServer.close(resolve));
  await deleteApp(app);
});

test("check 1: a missing or blank client ID is refused before the proof is looked at", async () => {
  const start = keyRequests;
  let servicesCalled = 0;
  for (const clientId of [undefined, "", "   "]) {
    const result = await call(proof(), { clientId: () => clientId, services: () => { servicesCalled += 1; return services(); } });
    assert.equal(result.status, 503);
    assert.equal(result.cache, "no-store");
    assert.equal(result.body.token, undefined);
  }
  assert.equal(keyRequests, start, "never downloaded keys");
  assert.equal(servicesCalled, 0, "never set up Firebase");
});

test("check 1: if the Firebase server tools refuse to start (e.g. emulator settings in production), 503", async () => {
  const result = await call(proof(), { services: () => { throw new Error("Emulators are forbidden in production."); } });
  assert.equal(result.status, 503);
});

test("bodies over the limit, malformed JSON and a missing credential are refused", async () => {
  const big = await handler()(new Request("http://localhost/api/auth/google", { method: "POST", body: JSON.stringify({ credential: "x".repeat(20_000) }) }));
  assert.equal(big.status, 413);
  const declared = await handler()(new Request("http://localhost/api/auth/google", { method: "POST", body: "{}", headers: { "content-length": "100000" } }));
  assert.equal(declared.status, 413);
  for (const body of ["not json", "{}", '{"credential":7}', '{"credential":""}']) {
    const response = await handler()(new Request("http://localhost/api/auth/google", { method: "POST", body }));
    assert.equal(response.status, 400, body);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("check 2: a failed key download is 503, not 401", async () => {
  const fresh = new OAuth2Client({ endpoints: { oauth2FederatedSignonPemCertsUrl: keyUrl } });
  keyStatus = 500;
  try { assert.equal((await call(proof(), { oauthClient: fresh })).status, 503); }
  finally { keyStatus = 200; }
  const unreachable = new OAuth2Client({ endpoints: { oauth2FederatedSignonPemCertsUrl: "http://127.0.0.1:9/certs" } });
  assert.equal((await call(proof(), { oauthClient: unreachable })).status, 503);
});

test("check 2: wrong audience, issuer, key, algorithm or expiry is 401", async () => {
  const now = nowSeconds();
  const cases: [string, string][] = [
    ["another app's client ID", proof({ aud: "999-other.apps.googleusercontent.com" })],
    ["no audience", proof({ aud: undefined })],
    ["a non-Google issuer", proof({ iss: "https://evil.example.com" })],
    // The library's default issuer list also contains its universe domain; the route passes Google's two issuers only.
    ["the library's universe-domain issuer", proof({ iss: "googleapis.com" })],
    ["signed with another key under our key ID", sign({ iss: "https://accounts.google.com", aud: CLIENT_ID, sub: newSub(), email: "x@ucdavis.edu", email_verified: true, hd: "ucdavis.edu", iat: now, exp: now + 600 }, { key: other.privateKey })],
    ["an unknown key ID", proof({}).replace(/^[^.]+/, b64({ alg: "RS256", kid: "nope", typ: "JWT" }))],
    ["alg none, no signature", `${b64({ alg: "none", kid: KID })}.${b64({ iss: "https://accounts.google.com", aud: CLIENT_ID, sub: newSub(), email: "x@ucdavis.edu", email_verified: true, hd: "ucdavis.edu", iat: now, exp: now + 600 })}.`],
    ["expired", proof({ iat: now - 7200, exp: now - 3600 })],
    ["issued in the future", proof({ iat: now + 3600, exp: now + 7200 })],
    ["a lifetime over a day", proof({ iat: now, exp: now + 3 * 86400 })],
    ["tampered claims", (() => { const [h, , s] = proof().split("."); return `${h}.${b64({ iss: "https://accounts.google.com", aud: CLIENT_ID, sub: newSub(), email: "x@ucdavis.edu", email_verified: true, hd: "ucdavis.edu", iat: now, exp: now + 600 })}.${s}`; })()],
    ["not a JWT", "not-a-token"],
  ];
  for (const [label, credential] of cases) {
    const result = await call(credential);
    assert.equal(result.status, 401, label);
    assert.equal(result.body.token, undefined, label);
  }
});

test("check 3: unverified, non-UC Davis, look-alike and uppercase accounts are 403", async () => {
  const cases: [string, Record<string, unknown>][] = [
    ["email_verified false", { email_verified: false }],
    ['email_verified "true" as text', { email_verified: "true" }],
    ["no email_verified", { email_verified: undefined }],
    ["no hd (a personal Google account)", { hd: undefined }],
    ["another school's hd", { hd: "berkeley.edu", email: "aggie@berkeley.edu" }],
    ["uppercase hd", { hd: "UCDAVIS.EDU" }],
    ["subdomain hd", { hd: "alumni.ucdavis.edu", email: "aggie@alumni.ucdavis.edu" }],
    ["uppercase email domain", { email: "Aggie@UCDAVIS.EDU" }],
    ["look-alike email", { email: "aggie@ucdavis.edu.evil.com" }],
    ["prefixed look-alike", { email: "aggie@evilucdavis.edu" }],
    ["gmail with a ucdavis hd", { email: "aggie@gmail.com" }],
  ];
  for (const [label, over] of cases) {
    const credential = proof(over);
    const result = await call(credential);
    assert.equal(result.status, 403, label);
    assert.equal((await db.collection(GOOGLE_ACCOUNTS).doc(subOf(credential)).get()).exists, false, `${label}: no lookup record`);
  }
});

test("checks 4 and 5: first sign-in creates one random account ID; the same Google account keeps it", async () => {
  const credential = proof();
  const sub = subOf(credential);
  const first = await call(credential);
  assert.equal(first.status, 200);
  assert.equal(first.cache, "no-store");
  const record = await db.collection(GOOGLE_ACCOUNTS).doc(sub).get();
  const data = record.data()!;
  assert.deepEqual(Object.keys(data).sort(), ["createdAt", "email", "uid"]);
  assert.match(data.uid, /^[A-Za-z0-9_-]{28}$/);
  assert.ok(!data.uid.includes(sub), "account ID isn't derived from the Google ID");
  assert.equal(data.email, emailOf(credential));
  assert.equal(typeof data.createdAt, "number");
  // The custom token: this account ID, with ucdavis: true as a developer claim (never a permanent claim).
  const token = decodeToken(first.body.token);
  assert.equal(token.uid, data.uid);
  assert.deepEqual(token.claims, { ucdavis: true });
  assert.equal((await getAuth(app).getUser(data.uid).catch(() => null))?.customClaims ?? undefined, undefined);

  const again = await call(proof({ sub, email: emailOf(credential) }));
  assert.equal(again.status, 200);
  assert.equal(decodeToken(again.body.token).uid, data.uid);
  const unchanged = await db.collection(GOOGLE_ACCOUNTS).doc(sub).get();
  assert.equal(unchanged.updateTime!.toMillis(), record.updateTime!.toMillis(), "the email is only saved when it changes");
});

test("the custom token signs in to the Auth emulator as that account, with the mark the rules check", async () => {
  const result = await call(proof());
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const response = await fetch(`http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=emulator`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: result.body.token, returnSecureToken: true }),
  });
  const session = await response.json();
  assert.equal(response.status, 200);
  sensitive.push(session.idToken, session.refreshToken);
  const decoded = await getAuth(app).verifyIdToken(session.idToken);
  assert.equal(decoded.uid, decodeToken(result.body.token).uid);
  assert.equal(decoded.firebase.sign_in_provider, "custom");
  assert.equal(decoded.ucdavis, true);
  assert.equal(hasUcDavisAccess(decoded), true);
  // No email, name or photo from Google lands on the account.
  const user = await getAuth(app).getUser(decoded.uid);
  assert.equal(user.email, undefined);
  assert.equal(user.displayName, undefined);
  assert.equal(user.photoURL, undefined);
});

test("a changed address keeps the account; a reused address gets a new account", async () => {
  const sub = newSub();
  const original = await call(proof({ sub, email: "first.address@ucdavis.edu" }));
  const changed = await call(proof({ sub, email: "new.address@ucdavis.edu" }));
  assert.equal(decodeToken(changed.body.token).uid, decodeToken(original.body.token).uid);
  assert.equal((await db.collection(GOOGLE_ACCOUNTS).doc(sub).get()).data()!.email, "new.address@ucdavis.edu");
  // UC Davis gives the old address to someone else: a different Google account ID, so a different account.
  const reused = await call(proof({ email: "first.address@ucdavis.edu" }));
  assert.equal(reused.status, 200);
  assert.notEqual(decodeToken(reused.body.token).uid, decodeToken(original.body.token).uid);
});

test("25 simultaneous first sign-ins for one Google account make one account", async () => {
  const sub = newSub();
  const results = await Promise.all(Array.from({ length: 25 }, () => call(proof({ sub }))));
  assert.deepEqual(results.map(r => r.status), Array(25).fill(200));
  const uids = new Set(results.map(r => decodeToken(r.body.token).uid));
  assert.equal(uids.size, 1);
  assert.equal((await db.collection(GOOGLE_ACCOUNTS).doc(sub).get()).data()!.uid, [...uids][0]);
});

test("a lookup record with a missing or invalid uid is an error, never a new account", async () => {
  for (const bad of [{}, { uid: "" }, { uid: null }, { uid: 42 }, { uid: "a/b" }, { uid: "x".repeat(129) }, { uid: ["x"] }]) {
    const sub = newSub();
    await db.collection(GOOGLE_ACCOUNTS).doc(sub).set({ ...bad, email: "kept@ucdavis.edu", createdAt: 1 });
    let minted = 0;
    const result = await call(proof({ sub }), { newUid: () => { minted += 1; return "should-never-be-used"; } });
    assert.equal(result.status, 500, JSON.stringify(bad));
    assert.equal(result.body.token, undefined);
    assert.equal(minted, 0);
    const after = (await db.collection(GOOGLE_ACCOUNTS).doc(sub).get()).data()!;
    assert.deepEqual(after, { ...bad, email: "kept@ucdavis.edu", createdAt: 1 }, "record left as it was");
  }
});

test("check 5: a signing failure is 503 and the lookup record still points at the same account", async () => {
  const credential = proof();
  const failing = () => ({ db, auth: { createCustomToken: async () => { throw new Error(`cannot sign ${credential}`); } } });
  const result = await call(credential, { services: failing as unknown as GoogleSignInDeps["services"] });
  assert.equal(result.status, 503);
  assert.equal(result.cache, "no-store");
  const uid = (await db.collection(GOOGLE_ACCOUNTS).doc(subOf(credential)).get()).data()!.uid;
  const retry = await call(proof({ sub: subOf(credential), email: emailOf(credential) }));
  assert.equal(decodeToken(retry.body.token).uid, uid);
});

test("Google's keys are downloaded once and reused by the one OAuth2Client", async () => {
  const client = new OAuth2Client({ endpoints: { oauth2FederatedSignonPemCertsUrl: keyUrl } });
  const start = keyRequests;
  for (let i = 0; i < 5; i++) assert.equal((await call(proof(), { oauthClient: client })).status, 200);
  assert.equal(keyRequests - start, 1);
});

test("logs hold only fixed reasons and account IDs: never proofs, tokens, emails or library messages", () => {
  assert.ok(logs.length > 40, `collected ${logs.length} log lines`);
  for (const line of logs) {
    assert.match(line, /^google-signin: (refused \([a-z-]+\)|ok [A-Za-z0-9_-]+)$/, line);
    assert.ok(!line.includes("@"), line);
    for (const secret of sensitive) if (secret && secret.length > 20) assert.ok(!line.includes(secret), "a proof or token was logged");
  }
});
