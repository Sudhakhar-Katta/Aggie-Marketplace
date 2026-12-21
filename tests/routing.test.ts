import assert from "node:assert/strict";
import test from "node:test";
import { nameStepPath, resolveAfterName, resolveAuthPage, resolveDashboard, resolveHome, safeNext, type AuthView, type PageResolution } from "../src/lib/routing.ts";
import { STEP_COUNT } from "../src/lib/onboarding.ts";

// `named` defaults to true so the original rows read as before; the name rows set it to false.
const view = (over: Partial<AuthView>): AuthView => ({ demo: false, signedIn: false, member: false, named: true, completed: false, ...over });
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

test("safeNext refuses control characters and backslashes that browsers would turn into another site", () => {
  // Browsers strip tabs and newlines from URLs, so each of these would become //evil.com.
  for (const next of ["/\t/evil.com", "/\n/evil.org", "/\r/evil.com", "/\r\n/evil.com", "/\u0000/evil.com", "/\u001f/evil.com", "/\u007f/evil.com", "\t//evil.com"]) {
    assert.equal(safeNext(next), "/dashboard", JSON.stringify(next));
  }
  // A backslash anywhere, not only right after the first slash.
  for (const next of ["/saved\\evil", "/a/\\\\evil.com", "/\\/evil.com"]) assert.equal(safeNext(next), "/dashboard", next);
  // What URLSearchParams.get returns for next=/%09/example.com: a real tab, refused.
  assert.equal(safeNext(new URLSearchParams("next=/%09/example.com").get("next")), "/dashboard");
  assert.equal(safeNext(new URLSearchParams("next=/%0A/example.org").get("next")), "/dashboard");
  // The same text as a literal string (percent sign kept) stays a path on this site, so it's allowed.
  assert.equal(safeNext("/%09/evil.com"), "/%09/evil.com");
  // Normal paths, with queries and fragments, still work.
  for (const next of ["/browse?q=desk%20lamp&sort=new", "/listings/abc123", "/welcome?step=3", "/saved#top", "/browse?next=//not-a-redirect"]) assert.equal(safeNext(next), next);
  // The name step and the after-name redirect use the same check.
  assert.equal(nameStepPath("/\t/evil.com"), "/welcome?step=2");
  assert.equal(resolveAfterName({ completed: true }, "/\n/evil.org", 3), "/dashboard");
  assert.deepEqual(resolveAuthPage(view({ signedIn: true, member: true, completed: true }), "/\t/evil.com"), { kind: "redirect", to: "/dashboard" });
});

// One assertion block per row of the 5-step routing table. `member` = signed in through /api/auth/google (the token carries the mark).

test("signed out", () => {
  const v = view({});
  assert.deepEqual(resolveHome(v, RESUME), { kind: "landing" });
  assert.deepEqual(resolveDashboard(v), { kind: "redirect", to: "/login?next=/dashboard" });
  assert.deepEqual(resolveAuthPage(v), { kind: "render" });
});

test("signed in without the mark (e.g. an old password session)", () => {
  const v = view({ signedIn: true });
  assert.deepEqual(resolveHome(v, RESUME), { kind: "landing" });
  assert.deepEqual(resolveDashboard(v), { kind: "redirect", to: "/login?next=/dashboard" });
  assert.deepEqual(resolveAuthPage(v), { kind: "render" });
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

test("a named member is never sent from a sign-in page to a sign-in page", () => {
  const done = view({ signedIn: true, member: true, named: true, completed: true });
  const unfinished = view({ signedIn: true, member: true, named: true });
  for (const next of ["/login", "/login?next=/login", "/signup", "/welcome?step=2"]) {
    assert.deepEqual(resolveAuthPage(done, next), { kind: "redirect", to: "/dashboard" });
    assert.deepEqual(resolveAuthPage(unfinished, next), { kind: "redirect", to: "/welcome" });
  }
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

test("member without a name is asked for one, even from /login, and keeps a safe next", () => {
  const v = view({ signedIn: true, member: true, named: false });
  assert.deepEqual(resolveAuthPage(v), { kind: "redirect", to: "/welcome?step=2" });
  assert.deepEqual(resolveAuthPage(v, "/saved"), { kind: "redirect", to: "/welcome?step=2&next=%2Fsaved" });
  assert.deepEqual(resolveAuthPage(v, "//evil.com"), { kind: "redirect", to: "/welcome?step=2" });
  assert.deepEqual(resolveAuthPage({ ...v, completed: true }, "/sell"), { kind: "redirect", to: "/welcome?step=2&next=%2Fsell" });
  // Sign-in pages are never a destination afterwards, so the name step can't bounce back to /login.
  assert.equal(nameStepPath("/login?next=/saved"), "/welcome?step=2");
  assert.equal(nameStepPath("/welcome?step=2"), "/welcome?step=2");
  // The dashboard and home don't depend on the name.
  assert.deepEqual(resolveDashboard(v), { kind: "render" });
  assert.deepEqual(resolveHome(v, 2), { kind: "resume-or-dashboard", step: 2 });
});

test("after the name step: next, else the dashboard or the next onboarding step", () => {
  assert.equal(resolveAfterName({ completed: true }, null, 3), "/dashboard");
  assert.equal(resolveAfterName({ completed: false }, null, 3), "/welcome?step=3");
  assert.equal(resolveAfterName({ completed: false }, "/saved", 3), "/saved");
  assert.equal(resolveAfterName({ completed: true }, "https://evil.com", 3), "/dashboard");
  assert.equal(resolveAfterName({ completed: true }, "/login", 3), "/dashboard");
  assert.equal(resolveAfterName({ completed: false }, "/signup?next=/x", 4), "/welcome?step=4");
});

const allViews = () => {
  const all: AuthView[] = [];
  for (const demo of [false, true]) for (const signedIn of [false, true]) for (const member of [false, true]) for (const named of [false, true]) for (const completed of [false, true]) all.push({ demo, signedIn, member, named, completed });
  return all;
};

test("no resolver ever points at a verification/inbox step", () => {
  const all = allViews();
  for (const v of all) {
    for (const res of [resolveHome(v, RESUME), resolveDashboard(v), resolveAuthPage(v), resolveAuthPage(v, "/saved")]) {
      if (res.kind === "redirect") assert.doesNotMatch(res.to, /step=(6|verify)/);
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
    if (route === "/login" || route === "/signup") return resolveAuthPage(v, next);
    // The name step renders its form for an unnamed member and otherwise moves on automatically.
    if (route === "/welcome" && new URLSearchParams(query).get("step") === "2" && v.member && v.named) return { kind: "redirect", to: resolveAfterName(v, next, 3) };
    if (route === "/") { const home = resolveHome(v, RESUME); return home.kind === "landing" ? { kind: "render" } : home.kind === "redirect" ? home : { kind: "redirect", to: "/dashboard" }; }
    return { kind: "render" };
  };
  for (const v of allViews()) for (const start of ["/", "/dashboard", "/login", "/login?next=/dashboard", "/login?next=/saved", "/login?next=/login", "/signup?next=/welcome?step=2", "/welcome?step=2&next=/login"]) {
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
