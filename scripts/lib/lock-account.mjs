// Core of scripts/lock-account.mjs (plan section 5: locking, copied sign-ins, rollback).
// Everything here takes an injected `auth` (firebase-admin Auth, or a fake in tests), so it never loads
// firebase-admin itself. It prints account ids and provider types only: never an email, phone number,
// password hash, token, or a library error message (some of those contain tokens).
import { DEMO_PROJECT } from "./env.mjs";

export const USAGE = "Usage: node scripts/lock-account.mjs <uid> [--recover | --unlock] [--live --project <id>]";

/** Firebase allows any 1–128 character uid; this script accepts only letters, digits, "_" and "-". */
export const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** Set to a non-empty value, any of these means a downloaded key could be used. The script refuses. */
export const KEY_VARS = ["GOOGLE_APPLICATION_CREDENTIALS", "FIREBASE_ADMIN_PRIVATE_KEY", "FIREBASE_ADMIN_CLIENT_EMAIL"];
export const EMULATOR_VARS = ["FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"];

/**
 * Plan section 5: wait at least 2 hours 30 minutes after sessions were last ended before turning an account back on.
 * A saved Google proof works for about 65 minutes, the custom token made from it for about 65 more, and Firebase
 * accepted tokens about 5 minutes past expiry in testing; the rest is margin. The CLI has no way to shorten it.
 */
export const UNLOCK_WAIT_MS = 150 * 60 * 1000;

/** Errors that mean the account was deleted or recreated under us: start again from the top. */
const RETRYABLE = new Set(["auth/user-not-found", "auth/uid-already-exists"]);

const isSet = value => typeof value === "string" && value.trim().length > 0;
const realSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A short, safe label for an error: its code if it looks like one, never its message. */
export function errorCode(error) {
  const code = error?.code;
  return typeof code === "string" && /^[A-Za-z0-9/_.-]{1,80}$/.test(code) ? code : "an unexpected error";
}

/** @returns {{ uid: string, mode: "lock"|"recover"|"unlock", live: boolean, project?: string } | { error: string }} */
export function parseArgs(argv) {
  const args = { uid: undefined, mode: "lock", live: false, project: undefined };
  let recover = false, unlock = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--recover") recover = true;
    else if (arg === "--unlock") unlock = true;
    else if (arg === "--live") args.live = true;
    else if (arg === "--project" || arg.startsWith("--project=")) {
      const value = arg === "--project" ? argv[++i] : arg.slice("--project=".length);
      if (!isSet(value) || value.startsWith("--")) return { error: "--project needs a project id." };
      args.project = value;
    } else if (arg.startsWith("-")) return { error: `Unknown option ${JSON.stringify(arg)}.` };
    else if (args.uid !== undefined) return { error: "Give exactly one uid." };
    else args.uid = arg;
  }
  if (args.uid === undefined) return { error: "Give the account's uid." };
  if (!UID_PATTERN.test(args.uid)) return { error: "The uid must be 1–128 letters, digits, \"_\" or \"-\"." };
  if (recover && unlock) return { error: "Use --recover or --unlock, not both." };
  args.mode = recover ? "recover" : unlock ? "unlock" : "lock";
  return args;
}

/** The project this run targets: --project, else GCLOUD_PROJECT, else the local demo project. */
export function projectIdFor(args, env) {
  return args.project || env?.GCLOUD_PROJECT || DEMO_PROJECT;
}

/** Why this run must not go ahead, or null. Without --live it only ever targets the Auth emulator and a demo- project. */
export function targetError(args, env) {
  const keys = KEY_VARS.filter(name => isSet(env?.[name]));
  if (keys.length) return `${keys.join(", ")} ${keys.length === 1 ? "is" : "are"} set. This script never uses downloaded keys: unset ${keys.length === 1 ? "it" : "them"} and try again.`;
  if (args.live) {
    if (!isSet(args.project)) return "--live needs --project <id>.";
    const emulators = EMULATOR_VARS.filter(name => isSet(env?.[name]));
    if (emulators.length) return `--live can't run while ${emulators.join(", ")} ${emulators.length === 1 ? "is" : "are"} set.`;
    return null;
  }
  if (!isSet(env?.FIREBASE_AUTH_EMULATOR_HOST)) return "FIREBASE_AUTH_EMULATOR_HOST is not set. Without --live this only runs against the local Auth emulator.";
  const projectId = projectIdFor(args, env);
  if (!projectId.startsWith("demo-")) return `Project "${projectId}" isn't a demo- project. A real project needs --live --project <id>.`;
  return null;
}

const VERBS = { lock: "LOCK", recover: "RECOVER (lock, then remove every added sign-in method and the email from)", unlock: "UNLOCK" };

/**
 * Live runs only: show the project and uid, then make the operator type both, exactly, on an interactive terminal.
 * @param {{ projectId: string, uid: string, mode: string, isTTY: boolean, ask: (question: string) => Promise<string>, print: (line: string) => void }} options
 */
export async function confirmLive({ projectId, uid, mode, isTTY, ask, print }) {
  if (!isTTY) { print("Refused: --live needs an interactive terminal so you can type the confirmation."); return false; }
  print(`LIVE PROJECT: about to ${VERBS[mode]} account ${uid} in project ${projectId}.`);
  print("Each use on live needs Tony's yes. Press Ctrl+C to stop.");
  if (await ask("Type the project id to continue: ") !== projectId) { print("Refused: the project id didn't match."); return false; }
  if (await ask("Type the uid to continue: ") !== uid) { print("Refused: the uid didn't match."); return false; }
  return true;
}

function validAfterSeconds(user) {
  const ms = Date.parse(user?.tokensValidAfterTime ?? "");
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : -Infinity;
}

/** Why `user` doesn't count as locked by a revoke that started at `revokedAt` (seconds), or null. */
function lockProblem(user, revokedAt) {
  if (user?.disabled !== true) return "the account wasn't disabled when it was read back";
  if (validAfterSeconds(user) < revokedAt) return "its sessions weren't ended when it was read back";
  return null;
}

/**
 * What sign-in methods are still on `user`. `passwordLeft` comes from `hasPassword(uid)` (an accounts:lookup), because
 * getUser() may not return a password hash, and a password added without an email isn't listed in providerData.
 */
function methodsLeft(user, passwordLeft) {
  const left = [];
  if (user.providerData?.length) left.push(`sign-in methods (${user.providerData.map(p => p.providerId).join(", ")})`);
  if (user.email) left.push("an email");
  if (user.phoneNumber) left.push("a phone number");
  if (passwordLeft || user.passwordHash) left.push("a password");
  return left;
}

/** Why `user` still has a sign-in method or email, or null. */
function strippedProblem(user, passwordLeft) {
  const left = methodsLeft(user, passwordLeft);
  return left.length ? `the account still has ${left.join(", ")}` : null;
}

function requireFunction(value, name) {
  if (typeof value !== "function") throw Object.assign(new Error(`${name} is required`), { code: "lock-account/missing-option" });
}

async function withRetries(once, { maxAttempts, delayMs, sleep }) {
  let lastReason = "";
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) await sleep(delayMs);
    try {
      const outcome = await once(attempt);
      if (outcome.ok) return { ...outcome, attempts: attempt };
      lastReason = outcome.reason;
    } catch (error) {
      if (!RETRYABLE.has(error?.code)) return { ok: false, attempts: attempt, reason: `stopped on ${errorCode(error)}` };
      lastReason = error.code === "auth/uid-already-exists" ? "the account reappeared while it was being created" : "the account disappeared while it was being locked";
    }
  }
  return { ok: false, attempts: maxAttempts, reason: `gave up after ${maxAttempts} attempts; last problem: ${lastReason}` };
}

/** One pass: disable (or create disabled), wait past the current second, end sessions, read back and confirm. */
async function lockOnce(auth, uid, attempt, { onStep, sleep }) {
  let created = false;
  await onStep("before-disable", attempt);
  try {
    await auth.updateUser(uid, { disabled: true });
  } catch (error) {
    if (error?.code !== "auth/user-not-found") throw error;
    await onStep("before-create", attempt);
    await auth.createUser({ uid, disabled: true }); // auth/uid-already-exists → retry from the top
    created = true;
  }
  await onStep("after-disable", attempt);
  // Revocation is stored in whole seconds, and sessions started in the same second stay valid. The account
  // can't start new sessions now, so waiting past this second covers every session from before the disable.
  await sleep(1000);
  const revokedAt = Math.floor(Date.now() / 1000);
  await auth.revokeRefreshTokens(uid); // auth/user-not-found → retry from the top
  await onStep("after-revoke", attempt);
  const user = await auth.getUser(uid); // auth/user-not-found → retry from the top
  const problem = lockProblem(user, revokedAt);
  return problem ? { ok: false, reason: problem } : { ok: true, created, user };
}

function retryOptions(options) {
  return {
    maxAttempts: options.maxAttempts ?? 5,
    delayMs: options.delayMs ?? 1000,
    sleep: options.sleep ?? realSleep,
    onStep: options.onStep ?? (async () => {}),
  };
}

/**
 * Lock (ban): disable the account, or create it already disabled if it's missing, then end its sessions.
 * Retries from the top if the account is deleted or recreated while this runs. `ok` is true only after the
 * account was read back disabled with its sessions ended. Never strips sign-in methods and never deletes.
 */
export async function lockAccount(auth, uid, options = {}) {
  const opts = retryOptions(options);
  return withRetries(attempt => lockOnce(auth, uid, attempt, opts), opts);
}

/**
 * Copied sign-in recovery: lock, then (still locked) remove every linked sign-in method and the email, end
 * sessions again and confirm none are left. The account stays locked. `deleteEmailAndPassword(uid)` removes
 * the email and password hash (firebase-admin's updateUser can't remove an email); `hasPassword(uid)` confirms
 * the password is gone.
 */
export async function recoverAccount(auth, uid, { deleteEmailAndPassword, hasPassword, ...options }) {
  requireFunction(deleteEmailAndPassword, "deleteEmailAndPassword");
  requireFunction(hasPassword, "hasPassword");
  const opts = retryOptions(options);
  return withRetries(async attempt => {
    const lock = await lockOnce(auth, uid, attempt, opts);
    if (!lock.ok) return lock;
    const providers = [...new Set((lock.user.providerData ?? []).map(p => p.providerId))];
    await opts.onStep("before-strip", attempt);
    if (providers.length) await auth.updateUser(uid, { providersToUnlink: providers });
    await deleteEmailAndPassword(uid);
    await opts.onStep("after-strip", attempt);
    const revokedAt = Math.floor(Date.now() / 1000);
    await auth.revokeRefreshTokens(uid);
    const user = await auth.getUser(uid);
    const problem = lockProblem(user, revokedAt) ?? strippedProblem(user, await hasPassword(uid));
    if (problem) return { ok: false, reason: problem };
    return {
      ok: true, created: lock.created, removedProviders: providers, hadEmail: Boolean(lock.user.email),
      hasDisplayName: Boolean(user.displayName), hasPhoto: Boolean(user.photoURL),
    };
  }, opts);
}

/**
 * Unlock: only an account with no sign-in methods, email, phone number or password left (run --recover first), and only
 * `minWaitMs` (2 hours 30 minutes) after its sessions were last ended. Then end sessions again, enable, read back and
 * confirm. Never creates a missing account. `unlockAt` (ms) is returned when it's too soon.
 */
export async function unlockAccount(auth, uid, { hasPassword, minWaitMs = UNLOCK_WAIT_MS, now = Date.now } = {}) {
  try {
    requireFunction(hasPassword, "hasPassword");
    const current = await auth.getUser(uid);
    const left = methodsLeft(current, await hasPassword(uid));
    if (left.length) return { ok: false, reason: `the account still has ${left.join(", ")}. Run --recover first` };
    const endedAt = Date.parse(current.tokensValidAfterTime ?? "");
    if (!Number.isFinite(endedAt)) return { ok: false, reason: "there's no record of its sessions being ended. Lock it first" };
    const unlockAt = endedAt + minWaitMs;
    if (now() < unlockAt) return { ok: false, unlockAt, reason: "it's too soon. Wait at least 2 hours 30 minutes after its sessions were last ended" };
    const revokedAt = Math.floor(Date.now() / 1000);
    await auth.revokeRefreshTokens(uid);
    await auth.updateUser(uid, { disabled: false });
    const user = await auth.getUser(uid);
    if (user.disabled !== false) return { ok: false, reason: "the account was still disabled when it was read back" };
    if (validAfterSeconds(user) < revokedAt) return { ok: false, reason: "its sessions weren't ended when it was read back" };
    return { ok: true, providers: (user.providerData ?? []).map(p => p.providerId), hasEmail: Boolean(user.email) };
  } catch (error) {
    if (error?.code === "auth/user-not-found") return { ok: false, reason: "there's no account with this uid, so there's nothing to unlock" };
    return { ok: false, reason: `stopped on ${errorCode(error)}` };
  }
}

const yesNo = value => (value ? "yes" : "no");

/**
 * The whole command. `connect({ projectId, live, env })` returns { auth, deleteEmailAndPassword, close }.
 * Returns the exit code: 0 confirmed, 1 refused or not confirmed, 2 bad arguments.
 */
export async function run({ argv, env, isTTY = false, ask = async () => "", print = console.log, connect, retry = {}, unlockWaitMs = UNLOCK_WAIT_MS }) {
  const args = parseArgs(argv);
  if ("error" in args) { print(`${args.error}\n${USAGE}`); return 2; }
  const problem = targetError(args, env);
  if (problem) { print(`Refused: ${problem}`); return 1; }
  const projectId = projectIdFor(args, env);
  if (args.live && !(await confirmLive({ projectId, uid: args.uid, mode: args.mode, isTTY, ask, print }))) return 1;

  const where = args.live ? `LIVE project ${projectId}` : `${projectId} (Auth emulator)`;
  print(`${args.mode === "lock" ? "Locking" : args.mode === "recover" ? "Recovering" : "Unlocking"} account ${args.uid} in ${where}.`);
  const session = await connect({ projectId, live: args.live, env });
  try {
    if (args.mode === "unlock") {
      const result = await unlockAccount(session.auth, args.uid, { hasPassword: session.hasPassword, minWaitMs: unlockWaitMs });
      if (!result.ok) {
        print(`NOT UNLOCKED: ${result.reason}. The account is unchanged.`);
        if (result.unlockAt) print(`It can be unlocked at ${new Date(result.unlockAt).toISOString()} (UTC) at the earliest.`);
        return 1;
      }
      print(`Unlocked: sessions were ended first, then the account was enabled (confirmed by reading it back).`);
      print(`Sign-in methods on the account: ${result.providers.length ? result.providers.join(", ") : "none"}. Email on the account: ${yesNo(result.hasEmail)}.`);
      print(`Last step, by hand: restore any moderator record (admins/${args.uid}), only after confirming who controls this account.`);
      return 0;
    }
    if (args.mode === "recover") {
      const result = await recoverAccount(session.auth, args.uid, { deleteEmailAndPassword: session.deleteEmailAndPassword, hasPassword: session.hasPassword, ...retry });
      if (!result.ok) { print(`FAILED after ${result.attempts} attempt(s): ${result.reason}. Don't unlock it; check the account in the Firebase console.`); return 1; }
      print(`Recovered, still LOCKED (attempts: ${result.attempts}${result.created ? "; the account didn't exist, so it was created disabled" : ""}).`);
      print(`Removed sign-in methods: ${result.removedProviders.length ? result.removedProviders.join(", ") : "none were linked"}. Removed an email: ${yesNo(result.hadEmail)}.`);
      print("Confirmed by reading it back: no sign-in methods, email, phone number or password left; disabled; sessions ended.");
      print(`Display name set: ${yesNo(result.hasDisplayName)}. Photo set: ${yesNo(result.hasPhoto)}. Check them before unlocking.`);
      print(`Next: confirm who the person is. --unlock works from ${new Date(Date.now() + UNLOCK_WAIT_MS).toISOString()} (UTC), 2 hours 30 minutes from now; then restore any moderator record last.`);
      return 0;
    }
    const result = await lockAccount(session.auth, args.uid, retry);
    if (!result.ok) { print(`FAILED after ${result.attempts} attempt(s): ${result.reason}. The account may NOT be locked; check it in the Firebase console.`); return 1; }
    print(`LOCKED: the account is disabled and its sessions were ended (confirmed by reading it back; attempts: ${result.attempts}).`);
    if (result.created) print("The account didn't exist, so it was created already disabled.");
    print(`Remove any moderator record (admins/${args.uid}) by hand. ID tokens already issued can keep regular access for up to an hour.`);
    return 0;
  } finally {
    await session.close?.();
  }
}
