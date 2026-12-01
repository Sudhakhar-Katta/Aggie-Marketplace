import assert from "node:assert/strict";
import test from "node:test";
import { VERIFY_PATH, resolveAuthPage, resolveDashboard, resolveHome, safeNext, verifyPath, type AuthView, type PageResolution } from "../src/lib/routing.ts";
import { STEP_COUNT } from "../src/lib/onboarding.ts";

const view = (over: Partial<AuthView>): AuthView => ({ demo: false, signedIn: false, unverified: false, member: false, completed: false, ...over });
const RESUME = 4;

test("safeNext only accepts internal absolute paths", () => {
  assert.equal(safeNext("/saved"), "/saved");
  assert.equal(safeNext("/browse?q=desk"), "/browse?q=desk");
  assert.equal(safeNext(null), "/dashboard");
  assert.equal(safeNext(""), "/dashboard");
  assert.equal(safeNext("//evil.com"), "/dashboard");
  assert.equal(safeNext("/\\evil.com"), "/dashboard");
  assert.equal(safeNext("https://evil.com"), "/dashboard");
  assert.equal(safeNext("javascript:alert(1)"), "/dashboard");
  assert.equal(safeNext("evil.com/path"), "/dashboard");
  assert.equal(safeNext(undefined, "/welcome"), "/welcome");
});

// One assertion block per row of the routing table.

test("signed out", () => {
  const v = view({});
  assert.deepEqual(resolveHome(v, RESUME), { kind: "landing" });
  assert.deepEqual(resolveDashboard(v), { kind: "redirect", to: "/login?next=/dashboard" });
  assert.deepEqual(resolveAuthPage(v), { kind: "render" });
});

test("signed in with a non-UC Davis account", () => {
  const v = view({ signedIn: true });
  assert.deepEqual(resolveHome(v, RESUME), { kind: "landing" });
  assert.deepEqual(resolveDashboard(v), { kind: "redirect", to: "/login?next=/dashboard" });
  assert.deepEqual(resolveAuthPage(v), { kind: "render" });
});

test("signed in with an unverified UC Davis account", () => {
  const v = view({ signedIn: true, unverified: true });
  assert.equal(VERIFY_PATH, "/welcome?step=3");
  assert.deepEqual(resolveHome(v, RESUME), { kind: "landing" });
  assert.deepEqual(resolveDashboard(v), { kind: "redirect", to: VERIFY_PATH });
  assert.deepEqual(resolveAuthPage(v), { kind: "redirect", to: VERIFY_PATH });
  assert.deepEqual(resolveAuthPage(v, "/saved"), { kind: "redirect", to: `${VERIFY_PATH}&next=%2Fsaved` });
});

test("the inbox step keeps a safe next page and drops an unsafe one", () => {
  assert.equal(verifyPath("/browse?q=desk"), `${VERIFY_PATH}&next=${encodeURIComponent("/browse?q=desk")}`);
  for (const bad of [null, undefined, "", "//evil.com", "/\\evil.com", "https://evil.com"]) assert.equal(verifyPath(bad), VERIFY_PATH, String(bad));
});

test("member, onboarding not done", () => {
  const v = view({ signedIn: true, member: true });
  assert.deepEqual(resolveHome(v, RESUME), { kind: "resume-or-dashboard", step: RESUME });
  assert.deepEqual(resolveDashboard(v), { kind: "render" });
  assert.deepEqual(resolveAuthPage(v), { kind: "redirect", to: "/welcome" });
  assert.deepEqual(resolveAuthPage(v, "/saved"), { kind: "redirect", to: "/saved" });
  assert.deepEqual(resolveAuthPage(v, "//evil.com"), { kind: "redirect", to: "/welcome" });
});

test("member, done", () => {
  const v = view({ signedIn: true, member: true, completed: true });
  assert.deepEqual(resolveHome(v, RESUME), { kind: "redirect", to: "/dashboard" });
  assert.deepEqual(resolveDashboard(v), { kind: "render" });
  assert.deepEqual(resolveAuthPage(v), { kind: "redirect", to: "/dashboard" });
  assert.deepEqual(resolveAuthPage(v, "/sell"), { kind: "redirect", to: "/sell" });
});

test("preview, not done", () => {
  const v = view({ demo: true });
  assert.deepEqual(resolveHome(v, RESUME), { kind: "landing" });
  assert.deepEqual(resolveDashboard(v), { kind: "render" });
  assert.deepEqual(resolveAuthPage(v), { kind: "render" });
});

test("preview, done", () => {
  const v = view({ demo: true, completed: true });
  assert.deepEqual(resolveHome(v, RESUME), { kind: "redirect", to: "/dashboard" });
  assert.deepEqual(resolveDashboard(v), { kind: "render" });
  assert.deepEqual(resolveAuthPage(v), { kind: "render" });
});

test("only an unverified account is ever sent to the inbox step", () => {
  const all: AuthView[] = [];
  for (const demo of [false, true]) for (const signedIn of [false, true]) for (const unverified of [false, true]) for (const member of [false, true]) for (const completed of [false, true]) all.push({ demo, signedIn, unverified, member, completed });
  for (const v of all) {
    for (const res of [resolveHome(v, RESUME), resolveDashboard(v), resolveAuthPage(v), resolveAuthPage(v, "/saved")]) {
      if (res.kind === "redirect" && res.to.startsWith(VERIFY_PATH)) assert.ok(v.unverified && !v.demo);
      if (res.kind === "resume-or-dashboard") assert.ok(res.step >= 1 && res.step <= STEP_COUNT);
    }
  }
});

test("no redirect loops: following redirects always ends on a rendered page", () => {
  // Model each gated page; /welcome, /browse, /saved, /sell always render (outside these resolvers).
  const resolve = (path: string, v: AuthView): PageResolution => {
    const [route, query = ""] = path.split("?");
    const next = new URLSearchParams(query).get("next");
    if (route === "/dashboard") return resolveDashboard(v);
    if (route === "/login") return resolveAuthPage(v, next);
    if (route === "/") { const home = resolveHome(v, RESUME); return home.kind === "landing" ? { kind: "render" } : home.kind === "redirect" ? home : { kind: "redirect", to: "/dashboard" }; }
    return { kind: "render" };
  };
  const all: AuthView[] = [];
  for (const demo of [false, true]) for (const signedIn of [false, true]) for (const unverified of [false, true]) for (const member of [false, true]) for (const completed of [false, true]) all.push({ demo, signedIn, unverified, member, completed });
  for (const v of all) for (const start of ["/", "/dashboard", "/login", "/login?next=/dashboard", "/login?next=/saved"]) {
    let path = start; const visited = new Set<string>();
    for (;;) {
      assert.ok(!visited.has(path), `loop for ${JSON.stringify(v)} starting at ${start}: ${[...visited].join(" -> ")}`);
      visited.add(path);
      const res = resolve(path, v);
      if (res.kind === "render") break;
      path = res.to;
    }
  }
});
