"use client";

import { useState } from "react";
import { authError } from "@/lib/auth-client";
import { emulatorCustomToken } from "@/lib/emulator-sign-in";

const TEST_UID = /^[A-Za-z0-9_-]{1,128}$/;
const randomTestId = () => `test-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Local emulator only: signs in with an unsigned custom token carrying the same mark the server adds.
 * Loaded by google-sign-in.tsx only when the build isn't a production build and emulators are on.
 */
export function EmulatorSignIn({ onToken }: { onToken: (token: string) => Promise<void> }) {
  const [uid, setUid] = useState(randomTestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <form className="emulator-sign-in info-note" onSubmit={async event => {
    event.preventDefault(); setError("");
    if (!TEST_UID.test(uid)) { setError("Use letters, numbers, - or _ for the test account ID."); return; }
    setBusy(true);
    try { await onToken(emulatorCustomToken(uid)); } catch (e) { setError(authError(e)); } finally { setBusy(false); }
  }}>
    <strong>Emulator test sign-in (local only)</strong>
    <label className="form-field">Test account ID<input value={uid} onChange={event => setUid(event.target.value)} autoComplete="off" spellCheck={false} /></label>
    <button className="button" type="submit" disabled={busy}>{busy ? "Please wait…" : "Sign in as a test student"}</button>
    {error && <span role="alert" className="inline-error">{error}</span>}
  </form>;
}
