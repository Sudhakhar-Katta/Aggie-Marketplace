"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { signInWithCustomToken } from "firebase/auth";
import { getFirebase } from "@/lib/firebase";
import { authError } from "@/lib/auth-client";
import { exchangeGoogleCredential, googleClientId, initializeGoogleButton, loadGoogleIdentity } from "@/lib/google-identity";
import { Icon } from "./ui";

/**
 * The emulator test sign-in. Both checks are replaced at build time, and `next build` sets NODE_ENV to
 * "production", so a production bundle has `null` here and never contains the test sign-in code.
 */
const EmulatorSignIn = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true"
  ? dynamic(() => import("./emulator-sign-in").then(module => module.EmulatorSignIn), { ssr: false })
  : null;

/** Help text shown next to the button: in-app browsers and shared computers. */
function SignInHelp() {
  return <div className="field-help google-help">
    <p>If this doesn&rsquo;t open, use Safari or Chrome. Some apps&rsquo; built-in browsers block Google sign-in.</p>
    <details>
      <summary>Using a shared computer?</summary>
      <p>Signing out of Aggie Marketplace doesn&rsquo;t sign you out of Google or UC Davis. When you&rsquo;re done, sign out here, then sign out of your UC Davis Google account and close the browser. Google&rsquo;s button may show the last person&rsquo;s name and photo. If it isn&rsquo;t you, choose another account.</p>
    </details>
  </div>;
}

export interface GoogleSignInProps {
  /** Preview mode: Google's button is shown switched off. Nobody is signed in, and `disabledAction` continues instead. */
  disabled?: boolean;
  disabledAction?: React.ReactNode;
  /** Rendered before the button (e.g. a Back button in onboarding). */
  leading?: React.ReactNode;
  actionsClassName?: string;
  /** Rendered under the button, above the help text (e.g. the sign-in page's short list of facts). */
  afterButton?: React.ReactNode;
}

/**
 * "Continue with UC Davis Google": the only way to sign in. Shared by /login and step 2 of /welcome.
 * After sign-in the provider sees the new member and the page's gate moves on (to the name box if needed).
 */
export function GoogleSignIn({ disabled = false, disabledAction, leading, actionsClassName = "onboarding-actions", afterButton }: GoogleSignInProps) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Bumped by "Try again" when Google's script was blocked, to run the loader again.
  const [attempt, setAttempt] = useState(0);

  async function signIn(token: string) {
    await signInWithCustomToken(getFirebase().auth, token);
  }

  useEffect(() => {
    if (disabled || !googleClientId) return;
    let cancelled = false;
    loadGoogleIdentity().then(id => {
      if (cancelled || !buttonRef.current) return;
      initializeGoogleButton(id, credential => {
        setBusy(true); setError("");
        exchangeGoogleCredential(credential).then(signIn).catch(e => setError(authError(e))).finally(() => setBusy(false));
      });
      const width = Math.max(200, Math.min(400, Math.floor(buttonRef.current.getBoundingClientRect().width) || 320));
      id.renderButton(buttonRef.current, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", logo_alignment: "left", width });
      setState("ready");
    }).catch(() => { if (!cancelled) setState("blocked"); });
    return () => { cancelled = true; };
  }, [disabled, attempt]);

  if (disabled) {
    return <>
      <button type="button" className="button google-placeholder" disabled aria-describedby="google-preview-note">Continue with UC Davis Google</button>
      <p id="google-preview-note" className="field-help">Sign-in is switched off in this preview. Nobody is signed in.</p>
      {afterButton}
      <div className={actionsClassName}>{leading}{disabledAction}</div>
    </>;
  }

  return <>
    {googleClientId ? <>
      <div ref={buttonRef} className="google-button" aria-busy={state === "loading" || busy} />
      {state === "loading" && <p className="field-help" role="status">Loading Google sign-in…</p>}
      {state === "blocked" && <><div role="alert" className="inline-error">Google&rsquo;s sign-in didn&rsquo;t load. Turn off any ad or script blocker for this site, or open it in Safari or Chrome.</div>
        <div className={actionsClassName}><button type="button" className="button" onClick={() => { setState("loading"); setAttempt(n => n + 1); }}>Try again</button></div></>}
      {busy && <p className="field-help" role="status" aria-live="polite">Signing you in…</p>}
    </> : <p className="info-note">UC Davis Google sign-in isn&rsquo;t set up on this server yet.</p>}
    {error && <div role="alert" className="inline-error">{error}</div>}
    {afterButton}
    <SignInHelp />
    {EmulatorSignIn && <EmulatorSignIn onToken={signIn} />}
    {leading && <div className={actionsClassName}>{leading}</div>}
  </>;
}
