// Lock, recover or unlock one Firebase Auth account (plan section 5).
//
//   node scripts/lock-account.mjs <uid>                     lock (ban): disable it, or create it already disabled
//                                                           if it's missing, then end its sessions
//   node scripts/lock-account.mjs <uid> --recover           copied sign-in: lock, then remove every added sign-in
//                                                           method and the email; it stays locked
//   node scripts/lock-account.mjs <uid> --unlock            only with no sign-in method, email or password left and
//                                                           2 h 30 min after sessions were last ended: end sessions,
//                                                           then enable
//   ... --live --project <id>                               a real project (asks you to type the project id and uid)
//
// Without --live it refuses unless FIREBASE_AUTH_EMULATOR_HOST is set and the project id (--project, GCLOUD_PROJECT,
// else demo-aggie-furniture-plus) starts with "demo-". With --live it uses Application Default Credentials
// (`gcloud auth application-default login`) and refuses if a downloaded key is configured. It never deletes an
// account, never sets custom claims and never touches Firestore (moderator records are removed/restored by hand).
import { createInterface } from "node:readline/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { run, errorCode } from "./lib/lock-account.mjs";

/** An Identity Toolkit error as a safe code: keep only the leading error name (e.g. USER_NOT_FOUND), never the rest. */
async function identityToolkitError(response, what) {
  const text = await response.text().catch(() => "");
  let reason = "";
  try { reason = String(JSON.parse(text)?.error?.message ?? "").match(/^[A-Z_]{3,60}/)?.[0] ?? ""; } catch {}
  const code = reason === "USER_NOT_FOUND" ? "auth/user-not-found" : `identitytoolkit/${reason || `http-${response.status}`}`;
  return Object.assign(new Error(`${what} failed`), { code });
}

/**
 * firebase-admin plus the two Identity Toolkit calls it can't make: removing an email, and reliably seeing whether a
 * password is set (getUser() may leave out the hash, and a password added without an email isn't in providerData).
 * Exported for the emulator tests.
 */
export async function connect({ projectId, live, env }) {
  const { initializeApp, applicationDefault, deleteApp } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");
  const credential = live ? applicationDefault() : undefined;
  const app = initializeApp(live ? { credential, projectId } : { projectId }, `lock-account-${Date.now()}`);
  const base = live
    ? "https://identitytoolkit.googleapis.com"
    : `http://${env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com`;

  async function authHeaders() {
    if (!live) return { Authorization: "Bearer owner" }; // the Auth emulator's admin credential
    const { access_token: accessToken } = await credential.getAccessToken();
    const headers = { Authorization: `Bearer ${accessToken}` };
    // Same quota-project header firebase-admin adds for user (gcloud) credentials.
    const quotaProject = env.GOOGLE_CLOUD_QUOTA_PROJECT || credential.getQuotaProjectId?.();
    if (quotaProject) headers["x-goog-user-project"] = quotaProject;
    return headers;
  }
  const accounts = async (method, body) => fetch(`${base}/v1/projects/${encodeURIComponent(projectId)}/accounts:${method}`, {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  // accounts:update with deleteAttribute EMAIL and PASSWORD. firebase-admin's updateUser can delete a display
  // name, photo, phone number or linked provider, but not an email.
  async function deleteEmailAndPassword(uid) {
    const response = await accounts("update", { localId: uid, deleteAttribute: ["EMAIL", "PASSWORD"] });
    if (response.ok) { await response.body?.cancel(); return; }
    throw await identityToolkitError(response, "accounts:update");
  }

  // accounts:lookup as an admin returns passwordHash when a password is set. Only its presence is used; it's never printed.
  async function hasPassword(uid) {
    const response = await accounts("lookup", { localId: [uid] });
    if (!response.ok) throw await identityToolkitError(response, "accounts:lookup");
    const body = await response.json().catch(() => ({}));
    const user = Array.isArray(body?.users) ? body.users.find(entry => entry?.localId === uid) : undefined;
    if (!user) throw Object.assign(new Error("accounts:lookup found no account"), { code: "auth/user-not-found" });
    return typeof user.passwordHash === "string" && user.passwordHash.length > 0;
  }

  return { auth: getAuth(app), deleteEmailAndPassword, hasPassword, close: () => deleteApp(app) };
}

let readline;
async function ask(question) {
  readline ??= createInterface({ input: process.stdin, output: process.stdout });
  return readline.question(question);
}

// Run only as a command, not when the tests import connect().
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    process.exitCode = await run({
      argv: process.argv.slice(2),
      env: process.env,
      isTTY: Boolean(process.stdin.isTTY),
      ask,
      print: line => console.log(line),
      connect,
    });
  } catch (error) {
    console.error(`FAILED: stopped on ${errorCode(error)}. The account may NOT be in the state you asked for; check it in the Firebase console.`);
    process.exitCode = 1;
  } finally {
    readline?.close();
  }
}
