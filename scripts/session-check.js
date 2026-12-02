// Aggie Marketplace: read-only old-session check (switch-over steps 3 and 6 of the Google-only sign-in plan).
//
// WHAT IT DOES
//   Reads the Firebase sign-in this browser profile saved for the site (IndexedDB "firebaseLocalStorageDb"),
//   decodes only the ID token's payload (uid, sign-in type, project, expiry), then sends two GET requests with it:
//     Firestore  users/<uid>                        (Authorization: Bearer <ID token>)
//     Storage    listings/check/check/check          (Authorization: Firebase <ID token>, a made-up photo)
//   It prints only the uid, sign-in type, expiry, the two response codes and PASS/FAIL with reasons.
//   It never prints, saves or logs the token, never uses the refresh token, never refreshes, signs in or out,
//   and never writes anything (if the database doesn't exist, it cancels the open so none is created).
//
// HOW TO RUN IT
//   1. Use the browser profile that holds the OLD password sign-in (not the Google one: tabs in a profile share a sign-in).
//   2. Open a static file on the site in that profile, e.g. https://aggiemarketplace.com/images/sofa.png, so no app code
//      runs beside the check. (Any page of the site works too; the saved sign-in belongs to the whole site.)
//   3. Fill in SETTINGS below in your copy, open DevTools > Console, paste the whole file and press Enter.
//   4. If it says the token expired, reload a normal page of the site in that profile so the old app renews it,
//      then run it again.
//
// WHY A CONSOLE SNIPPET
//   The check has to read the old session where it lives: this profile's storage for the site's origin. A page of the
//   new app can't be used (step 3 runs before it's deployed, and it mustn't touch the old session), and copying the
//   token out to a local script would expose it. DevTools > Sources > Snippets can save it if you run it often.
//
// SAFETY: only paste this exact, reviewed file from the repo. Never paste console code someone sends you; pasted code
//   runs as you on the site and can read your sign-in. Chrome asks you to type "allow pasting" the first time.
(async () => {
  // ----- SETTINGS (edit these) -----
  const SETTINGS = {
    expectedUid: "",                       // the old password account's uid (Firebase console > Authentication)
    expectedSignInType: "password",        // "password" for steps 3 and 6
    projectId: "aggie-furniture-plus",
    storageBucket: "aggie-furniture-plus.firebasestorage.app",
    expectedFirestoreCode: null,           // step 3: 200   step 6: 403
    expectedStorageCode: null,             // step 3: 404   step 6: 403
    // Leave these alone. Only local emulator tests change them (to http://127.0.0.1:<port>).
    firestoreOrigin: "https://firestore.googleapis.com",
    storageOrigin: "https://firebasestorage.googleapis.com",
  };
  // ----- END OF SETTINGS -----

  const report = { result: "FAIL", uid: null, signInType: null, expiresAt: null, minutesLeft: null, firestore: null, storage: null, reasons: [] };
  const finish = () => {
    if (report.reasons.length === 0) report.result = "PASS";
    console.log([
      `Old-session check: ${report.result}`,
      `  Account (uid):  ${report.uid ?? "-"}`,
      `  Sign-in type:   ${report.signInType ?? "-"}`,
      `  Token expires:  ${report.expiresAt ? `${report.expiresAt} (${report.minutesLeft} minutes left)` : "-"}`,
      `  Firestore users/<uid>:              ${report.firestore ?? "not checked"} (expected ${SETTINGS.expectedFirestoreCode})`,
      `  Storage listings/check/check/check: ${report.storage ?? "not checked"} (expected ${SETTINGS.expectedStorageCode})`,
      ...report.reasons.map(reason => `  - ${reason}`),
    ].join("\n"));
    return report;
  };
  const fail = reason => { report.reasons.push(reason); };

  // Settings must be filled in, and the token may only ever go to Google's endpoints or a local emulator.
  const isCode = code => Number.isInteger(code) && code >= 100 && code <= 599;
  const okOrigin = (origin, host) => origin === `https://${host}` || /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}$/.test(origin);
  if (typeof SETTINGS.expectedUid !== "string" || SETTINGS.expectedUid === "") fail("Fill in SETTINGS.expectedUid.");
  if (typeof SETTINGS.expectedSignInType !== "string" || SETTINGS.expectedSignInType === "") fail("Fill in SETTINGS.expectedSignInType.");
  if (typeof SETTINGS.projectId !== "string" || SETTINGS.projectId === "") fail("Fill in SETTINGS.projectId.");
  if (typeof SETTINGS.storageBucket !== "string" || SETTINGS.storageBucket === "") fail("Fill in SETTINGS.storageBucket.");
  if (!isCode(SETTINGS.expectedFirestoreCode) || !isCode(SETTINGS.expectedStorageCode)) fail("Fill in both expected codes (step 3: 200 and 404; step 6: 403 and 403).");
  if (!okOrigin(SETTINGS.firestoreOrigin, "firestore.googleapis.com") || !okOrigin(SETTINGS.storageOrigin, "firebasestorage.googleapis.com")) {
    fail("The request origins must be Google's or a local emulator. Restore them from the repo.");
  }
  if (report.reasons.length) return finish();

  // Read the saved sign-in without creating or changing anything.
  const saved = await new Promise(resolve => {
    let request, upgradeCancelled = false;
    try { request = indexedDB.open("firebaseLocalStorageDb"); } catch { resolve({ error: true }); return; }
    request.onupgradeneeded = () => { upgradeCancelled = true; request.transaction.abort(); }; // no database: don't create one
    request.onerror = () => resolve(upgradeCancelled ? { sessions: [] } : { error: true });
    request.onsuccess = () => {
      const db = request.result;
      const done = value => { db.close(); resolve(value); };
      if (!db.objectStoreNames.contains("firebaseLocalStorage")) return done({ sessions: [] });
      let getAll;
      try { getAll = db.transaction("firebaseLocalStorage", "readonly").objectStore("firebaseLocalStorage").getAll(); }
      catch { return done({ error: true }); }
      getAll.onerror = () => done({ error: true });
      getAll.onsuccess = () => done({
        sessions: (getAll.result || [])
          .filter(entry => typeof entry?.fbase_key === "string" && /^firebase:authUser:[^:]+:\[DEFAULT\]$/.test(entry.fbase_key))
          .map(entry => entry.value),
      });
    };
  });
  if (saved.error) { fail("Couldn't read this profile's saved sign-in for the site."); return finish(); }
  if (saved.sessions.length === 0) { fail("No saved sign-in for this site in this browser profile. Use the profile with the old password sign-in."); return finish(); }
  if (saved.sessions.length > 1) { fail("More than one saved sign-in for this site. Stopping rather than guessing."); return finish(); }
  const idToken = saved.sessions[0]?.stsTokenManager?.accessToken;
  if (typeof idToken !== "string" || idToken.split(".").length !== 3) { fail("The saved sign-in has no ID token. Reload a page of the site in this profile, then try again."); return finish(); }

  // Decode the payload only (the middle part). The signature isn't checked here; the servers check it.
  let payload = null;
  try {
    const part = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")), c => c.charCodeAt(0));
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch { payload = null; }
  if (!payload || typeof payload !== "object") { fail("The saved ID token couldn't be read."); return finish(); }

  report.uid = typeof payload.user_id === "string" ? payload.user_id : typeof payload.sub === "string" ? payload.sub : null;
  report.signInType = typeof payload.firebase?.sign_in_provider === "string" ? payload.firebase.sign_in_provider : null;
  const expMs = Number.isFinite(payload.exp) ? payload.exp * 1000 : NaN;
  if (Number.isFinite(expMs)) {
    report.expiresAt = new Date(expMs).toLocaleTimeString();
    report.minutesLeft = Math.floor((expMs - Date.now()) / 60000);
  }
  if (report.uid !== SETTINGS.expectedUid) fail(`Wrong account: expected uid ${SETTINGS.expectedUid}.`);
  if (report.signInType !== SETTINGS.expectedSignInType) fail(`Wrong sign-in type: expected "${SETTINGS.expectedSignInType}".`);
  if (payload.aud !== SETTINGS.projectId) fail(`The token isn't for project ${SETTINGS.projectId}.`);
  if (!Number.isFinite(expMs) || expMs - Date.now() < 60000) fail("The token has expired (or expires within a minute). Reload a page of the site in this profile, then run the check again.");
  if (report.reasons.length) return finish(); // don't send a token that already failed

  // Two GET requests. Only the status codes are kept; response bodies are discarded unread.
  const status = async (url, authorization) => {
    try {
      const response = await fetch(url, { method: "GET", headers: { Authorization: authorization }, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
      try { await response.body?.cancel(); } catch {}
      return response.status;
    } catch {
      return "request failed";
    }
  };
  const uidPath = encodeURIComponent(SETTINGS.expectedUid);
  report.firestore = await status(
    `${SETTINGS.firestoreOrigin}/v1/projects/${encodeURIComponent(SETTINGS.projectId)}/databases/(default)/documents/users/${uidPath}`,
    `Bearer ${idToken}`);
  report.storage = await status(
    `${SETTINGS.storageOrigin}/v0/b/${encodeURIComponent(SETTINGS.storageBucket)}/o/listings%2Fcheck%2Fcheck%2Fcheck`,
    `Firebase ${idToken}`);
  if (report.firestore !== SETTINGS.expectedFirestoreCode) fail(`Firestore returned ${report.firestore}, expected ${SETTINGS.expectedFirestoreCode}.`);
  if (report.storage !== SETTINGS.expectedStorageCode) fail(`Storage returned ${report.storage}, expected ${SETTINGS.expectedStorageCode}.`);
  return finish();
})();
