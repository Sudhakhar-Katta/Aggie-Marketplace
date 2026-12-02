import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, mock, test } from "node:test";

// Runs the real browser code (src/lib/firebase.ts and auth-client.ts) with stand-ins for the Firebase SDKs.
type App = { name: string };
type Log = { apps: App[]; loaded: number; appCheck: { app: string; key: string; autoRefresh?: boolean }[]; getToken: () => Promise<{ token: string }> };
const g = globalThis as unknown as { stub: Log };

const js = (code: string) => `data:text/javascript,${encodeURIComponent(code)}`;
const stubs: Record<string, string> = {
  "firebase/app": js(`const s = () => globalThis.stub;
    export const getApps = () => s().apps;
    export const getApp = () => { const app = s().apps.find(a => a.name === "[DEFAULT]"); if (!app) throw new Error("app/no-app"); return app; };
    export const initializeApp = (config, name = "[DEFAULT]") => { const app = { name }; s().apps.push(app); return app; };`),
  "firebase/auth": js("export const getAuth = app => ({ app }); export const connectAuthEmulator = () => {};"),
  "firebase/firestore": js("export const getFirestore = app => ({ app }); export const connectFirestoreEmulator = () => {};"),
  "firebase/storage": js("export const getStorage = app => ({ app }); export const connectStorageEmulator = () => {};"),
  "firebase/app-check": js(`globalThis.stub.loaded++;
    export class ReCaptchaEnterpriseProvider { constructor(key) { this.key = key; } }
    export const initializeAppCheck = (app, { provider, isTokenAutoRefreshEnabled }) => { globalThis.stub.appCheck.push({ app: app.name, key: provider.key, autoRefresh: isTokenAutoRefreshEnabled }); return {}; };
    export const getLimitedUseToken = () => globalThis.stub.getToken();`),
};
registerHooks({ resolve: (specifier, context, next) => stubs[specifier] ? { url: stubs[specifier], shortCircuit: true } : next(specifier, context) });

const config = ["API_KEY", "AUTH_DOMAIN", "PROJECT_ID", "STORAGE_BUCKET", "APP_ID"];
for (const name of config) process.env[`NEXT_PUBLIC_FIREBASE_${name}`] = "demo";

beforeEach(() => { g.stub = { apps: [], loaded: 0, appCheck: [], getToken: async () => ({ token: "app-check-token" }) }; });

/** A fresh copy of src/lib/firebase.ts: like a new page load, with its settings read again. */
let copies = 0;
async function load(settings: { key?: string; emulators?: string }) {
  for (const [name, value] of [["NEXT_PUBLIC_RECAPTCHA_SITE_KEY", settings.key], ["NEXT_PUBLIC_USE_FIREBASE_EMULATORS", settings.emulators]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
  return await import(`../src/lib/firebase.ts?copy=${copies++}`) as typeof import("../src/lib/firebase.ts");
}

// These two run first: Node caches firebase/app-check after its first import.
test("without a reCAPTCHA key, App Check is never loaded", async () => {
  const { botCheckEnabled, getAppCheckToken } = await load({});
  assert.equal(botCheckEnabled, false);
  assert.equal(await getAppCheckToken(), null);
  assert.equal(g.stub.loaded, 0);
  assert.deepEqual(g.stub.apps, []);
});

test("with the emulators, App Check is never loaded, even if a key is set", async () => {
  const { botCheckEnabled, getAppCheckToken } = await load({ key: "site-key", emulators: "true" });
  assert.equal(botCheckEnabled, false);
  assert.equal(await getAppCheckToken(), null);
  assert.equal(g.stub.loaded, 0);
});

test("App Check gets its own Firebase app, created after the main one", async () => {
  const { botCheckEnabled, getAppCheckToken, getFirebase } = await load({ key: "site-key" });
  assert.equal(botCheckEnabled, true);
  assert.equal(await getAppCheckToken(), "app-check-token");
  assert.equal(await getAppCheckToken(), "app-check-token");
  assert.deepEqual(g.stub.apps.map(app => app.name), ["[DEFAULT]", "app-check"]);
  assert.ok(g.stub.appCheck.length > 0);
  for (const call of g.stub.appCheck) assert.deepEqual(call, { app: "app-check", key: "site-key", autoRefresh: false });
  assert.equal((getFirebase().auth as unknown as { app: App }).app.name, "[DEFAULT]");
});

test("a failed token request gives no token instead of an error", async () => {
  const { getAppCheckToken } = await load({ key: "site-key" });
  g.stub.getToken = async () => { throw new Error("appCheck/recaptcha-error"); };
  assert.equal(await getAppCheckToken(), null);
});

test("a blocked reCAPTCHA script (which never finishes) gives no token after 10 seconds", async () => {
  const { getAppCheckToken } = await load({ key: "site-key" });
  g.stub.getToken = () => new Promise(() => {});
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let result: string | null | undefined;
    void getAppCheckToken().then(token => { result = token; });
    const settle = () => new Promise(resolve => setImmediate(resolve));
    await settle(); mock.timers.tick(9_999); await settle();
    assert.equal(result, undefined);
    mock.timers.tick(1); await settle();
    assert.equal(result, null);
  } finally { mock.timers.reset(); }
});

test("the email request carries the token when there is one, and is still sent when there isn't", async () => {
  await load({ key: "site-key" });
  const { requestVerificationEmail } = await import("../src/lib/auth-client.ts");
  const user = { getIdToken: async () => "id-token" } as unknown as Parameters<typeof requestVerificationEmail>[0];
  const sent: Record<string, string>[] = [];
  mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => { sent.push(init.headers as Record<string, string>); return Response.json({ ok: true }); });
  try {
    assert.equal((await requestVerificationEmail(user)).status, 200);
    g.stub.getToken = async () => { throw new Error("blocked"); };
    assert.equal((await requestVerificationEmail(user)).status, 200);
  } finally { mock.restoreAll(); }
  assert.deepEqual(sent, [
    { Authorization: "Bearer id-token", "X-Firebase-AppCheck": "app-check-token" },
    { Authorization: "Bearer id-token" },
  ]);
});
