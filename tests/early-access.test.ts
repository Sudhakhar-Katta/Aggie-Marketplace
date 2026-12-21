import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { codeFromRandom, CODE_ALPHABET, decideRedeem, formatCode, invitePath, isWellFormedCode, MAX_FAILED_ATTEMPTS, nextAttempts, normalizeCode, tooManyAttempts, validateNewInvite, type InviteCode } from "../src/lib/early-access.ts";
import { handleEarlyAccess, parseAllowlist, type EarlyAccessStore, type InviteSummary } from "../src/lib/early-access-server.ts";

const invite = (over: Partial<InviteCode> = {}): InviteCode => ({ label: "Roommates", maxUses: 2, uses: 0, disabled: false, createdAt: 1, createdBy: "mod", ...over });

test("codes: alphabet, normalizing, format, links", () => {
  for (let i = 0; i < 50; i++) assert.ok(isWellFormedCode(codeFromRandom(n => randomBytes(n))));
  assert.equal(normalizeCode(" abcd-efgh "), "ABCDEFGH");
  assert.equal(normalizeCode(42), "");
  assert.equal(isWellFormedCode("ABCDEFGH"), true);
  assert.equal(isWellFormedCode("ABCDEFG0"), false); // 0 isn't in the alphabet
  assert.equal(isWellFormedCode("ABCDEFG"), false);
  assert.equal(formatCode("ABCDEFGH"), "ABCD-EFGH");
  assert.equal(invitePath("ABCDEFGH"), "/invite?code=ABCD-EFGH");
  assert.ok(!/[015ILOS]/.test(CODE_ALPHABET));
  // Bytes past the last whole run of the alphabet are skipped, so every letter is equally likely.
  assert.equal(codeFromRandom(() => new Uint8Array([255, 254, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])), "2346789A");
});

test("redeeming: access, unknown, disabled, used up", () => {
  assert.equal(decideRedeem(invite(), true), "already");
  assert.equal(decideRedeem(null, false), "unknown");
  assert.equal(decideRedeem(invite({ disabled: true }), false), "disabled");
  assert.equal(decideRedeem(invite({ uses: 2 }), false), "used-up");
  assert.equal(decideRedeem(invite({ uses: 1 }), false), "granted");
});

test("new invites need a name and 1-200 uses", () => {
  assert.deepEqual(validateNewInvite({ label: "  Ski   club ", maxUses: 10 }), { label: "Ski club", maxUses: 10 });
  assert.ok("error" in validateNewInvite({ label: "", maxUses: 10 }));
  assert.ok("error" in validateNewInvite({ label: "x".repeat(61), maxUses: 10 }));
  assert.ok("error" in validateNewInvite({ label: "A", maxUses: 0 }));
  assert.ok("error" in validateNewInvite({ label: "A", maxUses: 2.5 }));
  assert.ok("error" in validateNewInvite({ label: "A", maxUses: "5" }));
  assert.ok("error" in validateNewInvite({ label: "A", maxUses: 201 }));
});

test("wrong-code attempts are limited per hour", () => {
  let a = null as { count: number; windowStart: number } | null;
  for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) a = nextAttempts(a, 1000 + i);
  assert.equal(tooManyAttempts(a, 2000), true);
  assert.equal(tooManyAttempts(a, 1000 + 3_600_000), false);
  assert.deepEqual(nextAttempts(a, 1000 + 3_600_000), { count: 1, windowStart: 1000 + 3_600_000 });
  assert.equal(tooManyAttempts(null, 0), false);
});

// ---- The route handler, with a fake store ----
function fakeStore(admins: string[] = []) {
  const invites = new Map<string, InviteCode>();
  const access = new Set<string>();
  const attempts = new Map<string, { count: number; windowStart: number }>();
  const store: EarlyAccessStore = {
    async hasAccess(uid) { return access.has(uid); },
    async isAdmin(uid) { return admins.includes(uid); },
    async attempts(uid) { return attempts.get(uid) ?? null; },
    async recordFailure(uid, now) { attempts.set(uid, nextAttempts(attempts.get(uid) ?? null, now)); },
    async redeem(uid, code) {
      const found = invites.get(code) ?? null;
      const outcome = decideRedeem(found, access.has(uid));
      if (outcome === "granted" && found) { found.uses++; access.add(uid); }
      return outcome;
    },
    async createInvite(code, data) { if (invites.has(code)) return false; invites.set(code, { ...data }); return true; },
    async listInvites() { return [...invites].map(([code, data]): InviteSummary => ({ code, ...data })); },
    async setDisabled(code, disabled) { const found = invites.get(code); if (!found) return false; found.disabled = disabled; return true; },
  };
  return { store, invites, access };
}
const student = (uid: string) => ({ uid, firebase: { sign_in_provider: "custom" }, ucdavis: true });
function call(store: EarlyAccessStore | null, body?: unknown, { token = "s1", codes = ["ABCDEFGH"], allow = [] as string[], admins = [] as string[] } = {}) {
  const lines: string[] = [];
  const request = new Request("https://x.invalid/api/early-access", { method: body === undefined ? "GET" : "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
  let n = 0;
  const response = handleEarlyAccess(request, {
    verifyToken: async t => { if (t === "bad") throw new Error("bad"); return t === "password" ? { uid: "p", firebase: { sign_in_provider: "password" } } : student(t); },
    store, allowlist: new Set(allow), adminlist: new Set(admins), newCode: () => codes[Math.min(n++, codes.length - 1)], now: () => 5000, log: line => lines.push(line),
  });
  return { response, lines };
}

test("route: sign-in checks come first", async () => {
  const { store } = fakeStore();
  assert.equal((await call(store, undefined, { token: "" }).response).status, 401);
  assert.equal((await call(store, undefined, { token: "bad" }).response).status, 401);
  assert.equal((await call(store, undefined, { token: "password" }).response).status, 403);
  assert.equal((await call(null).response).status, 503);
});

test("route: a moderator makes an invite, a student redeems it, it runs out", async () => {
  const { store, invites } = fakeStore(["mod"]);
  assert.equal((await call(store, { action: "create", label: "Roommates", maxUses: 1 }, { token: "s1" }).response).status, 403);
  const made = await (await call(store, { action: "create", label: "Roommates", maxUses: 1 }, { token: "mod" }).response).json();
  assert.equal(made.invite.code, "ABCDEFGH");
  assert.equal(invites.get("ABCDEFGH")?.createdBy, "mod");

  assert.deepEqual(await (await call(store, undefined, { token: "s1" }).response).json(), { access: false, admin: false });
  const ok = await call(store, { action: "redeem", code: "abcd-efgh" }, { token: "s1" }).response;
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).outcome, "granted");
  assert.deepEqual(await (await call(store, undefined, { token: "s1" }).response).json(), { access: true, admin: false });
  assert.equal((await (await call(store, { action: "redeem", code: "ABCDEFGH" }, { token: "s1" }).response).json()).outcome, "already");

  const late = await call(store, { action: "redeem", code: "ABCDEFGH" }, { token: "s2" }).response;
  assert.equal(late.status, 400);
  assert.equal((await late.json()).outcome, "used-up");
  // Moderators always have access, with or without a code.
  assert.deepEqual(await (await call(store, undefined, { token: "mod" }).response).json(), { access: true, admin: true });
});

test("route: a code clash tries again; disable stops new redemptions", async () => {
  const { store } = fakeStore(["mod"]);
  await call(store, { action: "create", label: "A", maxUses: 5 }, { token: "mod", codes: ["ABCDEFGH"] }).response;
  const second = await (await call(store, { action: "create", label: "B", maxUses: 5 }, { token: "mod", codes: ["ABCDEFGH", "BCDEFGHJ"] }).response).json();
  assert.equal(second.invite.code, "BCDEFGHJ");
  assert.equal((await call(store, { action: "disable", code: "BCDE-FGHJ" }, { token: "mod" }).response).status, 200);
  assert.equal((await (await call(store, { action: "redeem", code: "BCDEFGHJ" }, { token: "s9" }).response).json()).outcome, "disabled");
  assert.equal((await call(store, { action: "disable", code: "ZZZZZZZZ" }, { token: "mod" }).response).status, 404);
  const list = await (await call(store, { action: "list" }, { token: "mod" }).response).json();
  assert.equal(list.invites.length, 2);
});

test("route: wrong codes are counted and then refused, and never logged", async () => {
  const { store } = fakeStore();
  for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) assert.equal((await call(store, { action: "redeem", code: "WRONG" + i }, { token: "s3" }).response).status, 400);
  const { response, lines } = call(store, { action: "redeem", code: "ABCDEFGH" }, { token: "s3" });
  assert.equal((await response).status, 429);
  assert.ok(lines.every(line => !line.includes("ABCDEFGH")));
  assert.equal((await call(store, "not an object", { token: "s3" }).response).status, 400);
  assert.equal((await call(store, { action: "redeem", code: "x".repeat(3000) }, { token: "s4" }).response).status, 400);
});

test("route: account IDs on the hosting allowlist have access without a code", async () => {
  const { store } = fakeStore();
  assert.deepEqual(await (await call(store, undefined, { token: "owner", allow: ["owner"] }).response).json(), { access: true, admin: false });
  assert.equal((await (await call(store, { action: "redeem", code: "ZZZZZZZZ" }, { token: "owner", allow: ["owner"] }).response).json()).outcome, "already");
  // Being on the list doesn't make anyone a moderator.
  assert.equal((await call(store, { action: "list" }, { token: "owner", allow: ["owner"] }).response).status, 403);
  assert.deepEqual([...parseAllowlist(" aB3_x-9, , bad/id\nQ2 ")], ["aB3_x-9", "Q2"]);
  assert.equal(parseAllowlist(undefined).size, 0);
});

test("route: launch admins from the hosting config see everything and manage invites", async () => {
  const { store } = fakeStore();
  const opts = { token: "owner", admins: ["owner"] };
  assert.deepEqual(await (await call(store, undefined, opts).response).json(), { access: true, admin: true });
  const made = await call(store, { action: "create", label: "Friends", maxUses: 3 }, opts).response;
  assert.equal(made.status, 200);
  assert.equal((await call(store, { action: "list" }, opts).response).status, 200);
  // Someone else isn't, even with the same list configured.
  assert.equal((await call(store, { action: "list" }, { token: "s5", admins: ["owner"] }).response).status, 403);
});
