"use client";

import { useEffect, useRef, useState } from "react";
import { reload, type User } from "firebase/auth";
import { authError, requestVerificationEmail, RESEND_COOLDOWN_SECONDS } from "@/lib/auth-client";
import { Icon } from "./ui";

const SENT = "We sent your link. Check your inbox and spam folder. It can take a minute.";
const RECENT = "We sent your link in the last minute. Check your inbox and spam folder before asking for another.";

/**
 * Shown to a signed-in UC Davis account that isn't verified yet (onboarding step 3 and /profile).
 * It sends the first email itself, once per browser tab, so every way of signing up or in is covered,
 * and it only says an email was sent after the server confirms it.
 */
export function CheckInbox({ user, next, actionsClassName = "form-actions" }: {
  user: User;
  /** Where to go once the email is verified. */
  next: string;
  actionsClassName?: string;
}) {
  const sentKey = `aggie-verification-sent-${user.uid}`;
  const [busy, setBusy] = useState(true);
  const [wait, setWait] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const started = useRef(false);

  function showSent(sentAt: number, message: string) {
    setWait(Math.max(0, RESEND_COOLDOWN_SECONDS - Math.floor((Date.now() - sentAt) / 1000)));
    setStatus(message);
  }

  async function send() {
    setBusy(true); setError(""); setStatus("Sending your verification email…");
    try {
      const result = await requestVerificationEmail(user);
      if (result === "verified") { await finish(); return; }
      const now = Date.now();
      sessionStorage.setItem(sentKey, String(now));
      showSent(now, result === "sent" ? SENT : RECENT);
    } catch (e) { setStatus(""); setError(authError(e)); }
    finally { setBusy(false); }
  }

  async function finish() {
    await reload(user);
    if (!user.emailVerified) { setStatus(`${user.email} isn’t verified yet. Open the link in the email first.`); return; }
    await user.getIdToken(true); // the rules read the token, so it must say verified before the next page loads
    window.location.assign(next);
  }

  async function check() {
    setBusy(true); setError("");
    try { await finish(); }
    catch (e) { setError(authError(e)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const sentAt = Number(sessionStorage.getItem(sentKey));
    if (!sentAt) { void send(); return; }
    showSent(sentAt, SENT);
    setBusy(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  return <>
    <p>Open the link we email to <strong>{user.email}</strong>, then come back here.</p>
    <p className="onboarding-status" role="status" aria-live="polite">{status}</p>
    {error && <div role="alert" className="inline-error">{error}</div>}
    <div className={actionsClassName}>
      <button type="button" className="button" disabled={busy || wait > 0} onClick={() => void send()}>{wait > 0 ? `Resend in ${wait}s` : "Resend email"}</button>
      <button type="button" className="button primary" disabled={busy} onClick={() => void check()}>I’ve verified<Icon name="arrow" size={18} /></button>
    </div>
  </>;
}
