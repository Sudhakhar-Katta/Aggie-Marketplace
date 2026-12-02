"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, updateProfile, type User } from "firebase/auth";
import { getFirebase } from "@/lib/firebase";
import { authError } from "@/lib/auth-client";
import { isUcDavisEmail } from "@/lib/domain";
import { Icon } from "./ui";

export interface AuthFormProps {
  initialMode?: "signup" | "signin";
  /** Preview mode: the form is visually identical but inert; the parent supplies `disabledAction`. */
  disabled?: boolean;
  /** Rendered above the form (e.g. the preview note). */
  note?: React.ReactNode;
  /** Rendered at the start of the actions row (e.g. a Back button). */
  leading?: React.ReactNode;
  /** Replaces the submit button when `disabled` (e.g. "Continue in preview"). */
  disabledAction?: React.ReactNode;
  showForgot?: boolean;
  /** Show the Create account / I have an account switch (the /login page hides it). */
  showModeToggle?: boolean;
  actionsClassName?: string;
  onSignedUp?: (user: User) => void;
  onSignedIn?: (user: User) => void;
}

/** Shared sign-up / sign-in form reused by the onboarding step and the /login page. */
export function AuthForm({ initialMode = "signup", disabled = false, note, leading, disabledAction, showForgot = false, showModeToggle = true, actionsClassName = "onboarding-actions", onSignedUp, onSignedIn }: AuthFormProps) {
  const [mode, setMode] = useState<"signup" | "signin">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const emailInvalid = email.trim().length > 0 && !isUcDavisEmail(email.trim());

  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (disabled) return; setError(""); setStatus("");
    if (!isUcDavisEmail(email.trim())) { setError("Use your @ucdavis.edu email address."); return; }
    if (mode === "signup" && password.length < 12) { setError("Use at least 12 characters for your password."); return; }
    setBusy(true);
    try {
      const { auth } = getFirebase();
      if (mode === "signup") {
        const credential = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
        await updateProfile(credential.user, { displayName: name.trim() });
        // No verification email (product decision): a UC Davis address is enough, so go straight on.
        onSignedUp?.(credential.user); // parent navigates; keep busy to block a double submit
      } else {
        const credential = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
        onSignedIn?.(credential.user);
      }
    } catch (e) { setError(authError(e)); setBusy(false); }
  }

  function resetPassword() {
    if (disabled) return;
    if (!isUcDavisEmail(email.trim())) { setError("Enter your UC Davis email above first."); return; }
    setError("");
    sendPasswordResetEmail(getFirebase().auth, email.trim().toLowerCase())
      .then(() => setStatus("If that account exists, a password reset email is on its way."))
      .catch(e => setError(authError(e)));
  }

  return (
    <>
      {note}
      {showModeToggle && <div className="tab-row">
        <button type="button" className={`chip ${mode === "signup" ? "selected" : ""}`} aria-pressed={mode === "signup"} disabled={disabled} onClick={() => { setMode("signup"); setError(""); }}>Create account</button>
        <button type="button" className={`chip ${mode === "signin" ? "selected" : ""}`} aria-pressed={mode === "signin"} disabled={disabled} onClick={() => { setMode("signin"); setError(""); }}>I have an account</button>
      </div>}
      <form className="auth-form" onSubmit={submit}>
        {mode === "signup" && <label className="form-field">First name<input required={!disabled} disabled={disabled} maxLength={40} autoComplete="given-name" value={name} onChange={e => setName(e.target.value)} /><small>Visible on your listings. Keep other details private.</small></label>}
        <label className="form-field">UC Davis email<input type="email" required={!disabled} disabled={disabled} autoComplete="email" placeholder="you@ucdavis.edu" aria-invalid={emailInvalid} value={email} onChange={e => setEmail(e.target.value)} />{emailInvalid && <small role="alert" className="field-error">Use your @ucdavis.edu email address.</small>}</label>
        <label className="form-field">Password<span className="password-field"><input type={show ? "text" : "password"} required={!disabled} disabled={disabled} minLength={mode === "signup" ? 12 : 1} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={e => setPassword(e.target.value)} /><button type="button" disabled={disabled} onClick={() => setShow(s => !s)} aria-pressed={show}>{show ? "Hide" : "Show"}</button></span>{mode === "signup" && <small>Use at least 12 characters.</small>}</label>
        {error && <div role="alert" className="inline-error">{error}</div>}
        {status && <p className="onboarding-status" role="status" aria-live="polite">{status}</p>}
        <div className={actionsClassName}>{leading}{disabled ? disabledAction : <button className="button primary" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}<Icon name="arrow" size={18} /></button>}</div>
        {showForgot && !disabled && <button className="text-button" type="button" disabled={busy} onClick={resetPassword}>Forgot your password?</button>}
      </form>
    </>
  );
}
