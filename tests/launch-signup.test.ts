import { test } from "node:test";
import assert from "node:assert/strict";
import { isUcDavisEmail, normalizeEmail, nextWindow, overLimit, MAX_SIGNUPS_PER_WINDOW, SIGNUP_WINDOW_MS } from "../src/lib/launch-signup.ts";
import { handleLaunchSignup, type LaunchSignupStore } from "../src/lib/launch-signup-server.ts";

test("only exact @ucdavis.edu addresses pass", () => {
  for (const ok of ["aggie@ucdavis.edu", "a.b-c_d+x@ucdavis.edu", "x@ucdavis.edu"]) assert.ok(isUcDavisEmail(ok), ok);
  for (const bad of ["", "aggie@gmail.com", "aggie@cs.ucdavis.edu", "aggie@ucdavis.edu.evil.com", "a b@ucdavis.edu",
    "a..b@ucdavis.edu", ".a@ucdavis.edu", "a.@ucdavis.edu", "@ucdavis.edu", "a@ucdavis.edu ", `${"a".repeat(70)}@ucdavis.edu`]) {
    assert.ok(!isUcDavisEmail(bad), bad);
  }
  assert.equal(normalizeEmail("  Aggie@UCDavis.EDU "), "aggie@ucdavis.edu");
  assert.equal(normalizeEmail(42), "");
});

test("hourly window counts and resets", () => {
  const w1 = nextWindow(null, 1000);
  assert.deepEqual(w1, { count: 1, windowStart: 1000 });
  let w = w1;
  for (let i = 0; i < MAX_SIGNUPS_PER_WINDOW - 1; i++) w = nextWindow(w, 2000);
  assert.ok(!overLimit(w, 2000));
  w = nextWindow(w, 2000);
  assert.ok(overLimit(w, 2000));
  assert.deepEqual(nextWindow(w, 1000 + SIGNUP_WINDOW_MS), { count: 1, windowStart: 1000 + SIGNUP_WINDOW_MS });
});

function fakeStore() {
  const saved = new Map<string, number>();
  const windows = new Map<string, { count: number; windowStart: number }>();
  const store: LaunchSignupStore = {
    countRequest: async (key, now) => { const next = nextWindow(windows.get(key) ?? null, now); windows.set(key, next); return next; },
    save: async (email, now) => { if (!saved.has(email)) saved.set(email, now); },
  };
  return { store, saved };
}
const post = (body: unknown, ip = "1.2.3.4") => new Request("http://x/api/launch-signup", {
  method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "x-forwarded-for": `${ip}, 10.0.0.1` },
});

test("saves once, normalized, and answers the same for a repeat", async () => {
  const { store, saved } = fakeStore();
  const logs: string[] = [];
  const deps = { store, now: () => 5, log: (l: string) => logs.push(l) };
  const first = await handleLaunchSignup(post({ email: " Aggie@UCDavis.edu" }), deps);
  assert.equal(first.status, 200);
  assert.equal((await first.json()).result, "saved");
  const again = await handleLaunchSignup(post({ email: "aggie@ucdavis.edu" }), deps);
  assert.equal((await again.json()).result, "saved");
  assert.deepEqual([...saved.keys()], ["aggie@ucdavis.edu"]);
  assert.equal(first.headers.get("cache-control"), "private, no-store");
  const bad = await handleLaunchSignup(post({ email: "aggie@gmail.com" }), deps);
  assert.equal(bad.status, 400);
  assert.ok(logs.every(l => !l.includes("@")), "never logs an email");
});

test("refuses bad bodies, honeypot, missing store, and too many tries", async () => {
  const { store, saved } = fakeStore();
  const deps = { store, now: () => 5, log: () => {} };
  assert.equal((await handleLaunchSignup(post("not json"), deps)).status, 400);
  assert.equal((await handleLaunchSignup(post(["x"]), deps)).status, 400);
  assert.equal((await handleLaunchSignup(post({ email: "x".repeat(2000) + "@ucdavis.edu" }), deps)).status, 400);
  const bot = await handleLaunchSignup(post({ email: "bot@ucdavis.edu", website: "spam" }), deps);
  assert.equal(bot.status, 200);
  assert.equal(saved.size, 0);
  assert.equal((await handleLaunchSignup(post({ email: "a@ucdavis.edu" }), { store: null, now: () => 5, log: () => {} })).status, 503);
  for (let i = 0; i < MAX_SIGNUPS_PER_WINDOW; i++) await handleLaunchSignup(post({ email: `s${i}@ucdavis.edu` }, "9.9.9.9"), deps);
  assert.equal((await handleLaunchSignup(post({ email: "late@ucdavis.edu" }, "9.9.9.9"), deps)).status, 429);
  assert.equal((await handleLaunchSignup(post({ email: "other@ucdavis.edu" }, "8.8.8.8"), deps)).status, 200);
  const failing: LaunchSignupStore = { countRequest: async () => { throw new Error("down"); }, save: async () => {} };
  assert.equal((await handleLaunchSignup(post({ email: "a@ucdavis.edu" }), { store: failing, now: () => 5, log: () => {} })).status, 503);
});
