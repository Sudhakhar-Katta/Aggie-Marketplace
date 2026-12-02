// Lock, recover or unlock one Firebase Auth account (plan section 5).
//
//   node scripts/lock-account.mjs <uid>                     lock (ban): disable it, or create it already disabled
//                                                           if it's missing, then end its sessions
//   node scripts/lock-account.mjs <uid> --recover           copied sign-in: lock, then remove every added sign-in
//                                                           method and the email; it stays locked
//   node scripts/lock-account.mjs <uid> --unlock            end sessions, then enable
//   ... --live --project <id>                               a real project (asks you to type the project id and uid)
//
// Without --live it refuses unless FIREBASE_AUTH_EMULATOR_HOST is set and the project id (--project, GCLOUD_PROJECT,
// else demo-aggie-furniture-plus) starts with "demo-". With --live it uses Application Default Credentials
// (`gcloud auth application-default login`) and refuses if a downloaded key is configured. It never deletes an
// account, never sets custom claims and never touches Firestore (moderator records are removed/restored by hand).
import { createInterface } from "node:readline/promises";
import { run, errorCode } from "./lib/lock-account.mjs";

/** firebase-admin and the one Identity Toolkit call it can't make (removing an email). */
async function connect({ projectId, live, env }) {
  const { initializeApp, applicationDefault, deleteApp } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");
  const credential = live ? applicationDefault() : undefined;
  const app = initializeApp(live ? { credential, projectId } : { projectId }, "lock-account");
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

  // accounts:update with deleteAttribute EMAIL and PASSWORD. firebase-admin's updateUser can delete a display
  // name, photo, phone number or linked provider, but not an email.
  async function deleteEmailAndPassword(uid) {
    const response = await fetch(`${base}/v1/projects/${encodeURIComponent(projectId)}/accounts:update`, {
      method: "POST",
      headers: { ...(await authHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ localId: uid, deleteAttribute: ["EMAIL", "PASSWORD"] }),
    });
    if (response.ok) { await response.body?.cancel(); return; }
    // Keep only the leading error code (e.g. USER_NOT_FOUND), never the rest of the message.
    const text = await response.text().catch(() => "");
    let reason = "";
    try { reason = String(JSON.parse(text)?.error?.message ?? "").match(/^[A-Z_]{3,60}/)?.[0] ?? ""; } catch {}
    const code = reason === "USER_NOT_FOUND" ? "auth/user-not-found" : `identitytoolkit/${reason || `http-${response.status}`}`;
    throw Object.assign(new Error("accounts:update failed"), { code });
  }

  return { auth: getAuth(app), deleteEmailAndPassword, close: () => deleteApp(app) };
}

let readline;
async function ask(question) {
  readline ??= createInterface({ input: process.stdin, output: process.stdout });
  return readline.question(question);
}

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
