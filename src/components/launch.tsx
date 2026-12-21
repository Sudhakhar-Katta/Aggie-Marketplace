"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { isEarly, launchConfig, launchDayLabel, launchShortLabel, msUntilOpen } from "@/lib/launch";
import { isWellFormedCode, normalizeCode, PENDING_INVITE_KEY, redeemMessages } from "@/lib/early-access";
import { useMarketplace } from "./marketplace-provider";

/** setTimeout can't wait longer than about 24.8 days; past that it fires at once. */
const MAX_TIMEOUT = 2_147_483_647;
/** Preview mode has no server: a redeemed invite is kept in this browser, like the rest of the preview. */
const PREVIEW_ACCESS_KEY = "aggie-preview-early-access-v1";

/** True until the launch time passes (src/lib/launch.ts). Flips by itself, without a reload. */
function useEarlyPhase() {
  const [early, setEarly] = useState(() => isEarly(launchConfig, Date.now()));
  useEffect(() => {
    const wait = msUntilOpen(launchConfig, Date.now());
    setEarly(isEarly(launchConfig, Date.now()));
    if (wait === null) return;
    const timer = window.setTimeout(() => setEarly(isEarly(launchConfig, Date.now())), Math.min(wait + 50, MAX_TIMEOUT));
    return () => window.clearTimeout(timer);
  }, []);
  return early;
}

interface EarlyAccessValue {
  early: boolean;
  /** Invite redeemed (or a moderator). null while it's being checked; false when signed out. */
  access: boolean | null;
  /** A real moderator, per the server (never the preview visitor). */
  moderator: boolean;
  redeem(code: string): Promise<{ ok: boolean; message: string }>;
}

const EarlyAccessContext = createContext<EarlyAccessValue | null>(null);

/**
 * Invite-only early selling (src/lib/early-access.ts): before launch, only students with a redeemed invite can list.
 * Members ask /api/early-access once; an invite link opened while signed out is redeemed right after sign-in.
 */
export function EarlyAccessProvider({ children }: { children: React.ReactNode }) {
  const { demo, member, user, loading } = useMarketplace();
  const early = useEarlyPhase();
  const [state, setState] = useState<{ uid: string; access: boolean; moderator: boolean } | null>(null);
  const [previewAccess, setPreviewAccess] = useState(false);
  const uid = user?.uid ?? "";

  useEffect(() => {
    if (!demo) return;
    try { setPreviewAccess(localStorage.getItem(PREVIEW_ACCESS_KEY) === "1"); } catch { /* storage off: no access */ }
  }, [demo]);

  const call = useCallback(async (init?: RequestInit) => {
    if (!user) throw new Error("Sign in first.");
    const response = await fetch("/api/early-access", { cache: "no-store", ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${await user.getIdToken()}` } });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  }, [user]);

  const redeem = useCallback(async (raw: string) => {
    const code = normalizeCode(raw);
    if (!isWellFormedCode(code)) return { ok: false, message: redeemMessages.unknown };
    if (demo) {
      try { localStorage.setItem(PREVIEW_ACCESS_KEY, "1"); } catch { /* the preview forgets on reload */ }
      setPreviewAccess(true);
      return { ok: true, message: "Preview: any well-formed code works here. " + redeemMessages.granted };
    }
    try {
      const { response, data } = await call({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "redeem", code }) });
      if (data.access === true) setState(current => ({ uid, access: true, moderator: current?.uid === uid ? current.moderator : false }));
      return { ok: response.ok && data.access === true, message: typeof data.message === "string" ? data.message : typeof data.error === "string" ? data.error : "Couldn't check that code. Try again." };
    } catch { return { ok: false, message: "Couldn't check that code. Check your connection and try again." }; }
  }, [demo, call, uid]);

  // Ask the server once per member, then redeem an invite link that was opened before signing in.
  useEffect(() => {
    if (demo || loading || !member || !uid || !early) return;
    let active = true;
    (async () => {
      try {
        const { response, data } = await call();
        if (!active) return;
        const next = { uid, access: response.ok && data.access === true, moderator: response.ok && data.admin === true };
        setState(next);
        const pending = (() => { try { return localStorage.getItem(PENDING_INVITE_KEY); } catch { return null; } })();
        if (pending) { try { localStorage.removeItem(PENDING_INVITE_KEY); } catch { /* ignore */ } }
        if (pending && !next.access) await redeem(pending);
      } catch { if (active) setState({ uid, access: false, moderator: false }); }
    })();
    return () => { active = false; };
  }, [demo, loading, member, uid, early, call, redeem]);

  const access = !early ? true : demo ? previewAccess : !member ? false : state?.uid === uid ? state.access : null;
  const moderator = !demo && member && state?.uid === uid && state.moderator;
  return <EarlyAccessContext.Provider value={{ early, access, moderator, redeem }}>{children}</EarlyAccessContext.Provider>;
}

/**
 * Early sellers mode, for one visitor:
 * - `early`: the site hasn't opened yet.
 * - `closed`: browsing is closed for this visitor (everyone before launch except real moderators).
 * - `canSell`: may list now (after launch everyone; before it, invited students and moderators). null while checking.
 * - `locked`: before launch without an invite: only the countdown, profile and the invite box.
 */
export function useLaunch() {
  const { admin, demo, listings, uid } = useMarketplace();
  const context = useContext(EarlyAccessContext);
  const early = context ? context.early : isEarly(launchConfig, Date.now());
  const access = context ? context.access : !early;
  const moderator = (admin && !demo) || !!context?.moderator;
  // A real count of what's up so far (members can read listings; visitors can't, so it's 0 for them and not shown).
  const listed = listings.filter(item => item.status === "available" && !item.hidden).length;
  const ownListed = listings.filter(item => item.ownerId === uid).length;
  return {
    early, closed: early && !moderator, canSell: !early || moderator ? true : access, locked: early && !moderator && access === false,
    redeem: context?.redeem ?? (async () => ({ ok: false, message: "Invites aren't available here." })),
    day: launchDayLabel(launchConfig), short: launchShortLabel(launchConfig), listed, ownListed,
  };
}

/** "12 pieces listed so far." Only when there's something to count. */
export function listedLine(listed: number): string {
  return listed === 0 ? "Be one of the first to list." : `${listed} ${listed === 1 ? "piece" : "pieces"} listed so far.`;
}

/** The thin band under the top bar before launch. */
export function EarlyBanner() {
  const { early, closed, canSell, day } = useLaunch();
  if (!early) return null;
  return <div className="early-banner"><span>{canSell
    ? <><strong>Early sellers:</strong> list now. Browsing opens {day}.{closed ? "" : " As a moderator, you can already see everything."}</>
    : <><strong>Opens {day}.</strong> Early selling is by invite only.</>}</span></div>;
}

/** Days, hours, minutes and seconds left, from a number of milliseconds. */
function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [
    { value: Math.floor(s / 86400), label: "days" },
    { value: Math.floor(s / 3600) % 24, label: "hours" },
    { value: Math.floor(s / 60) % 60, label: "min" },
    { value: s % 60, label: "sec" },
  ];
}

/**
 * The countdown to launch. It renders after mount only (the server's clock and the visitor's differ, and a
 * prerendered page would show a stale time), and screen readers get one plain sentence instead of ticking numbers.
 */
export function Countdown({ className = "" }: { className?: string }) {
  const { day } = useLaunch();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const launchAt = launchConfig.launchAt;
  if (launchAt === null) return null;
  const left = now === null ? null : launchAt - now;
  if (left !== null && left <= 0) return null;
  return <div className={`countdown${className ? ` ${className}` : ""}`}>
    <p className="sr-only">Opens {day}.</p>
    <ol aria-hidden="true">
      {parts(left ?? 0).map(part => <li key={part.label}><span className="countdown-value">{left === null ? "--" : String(part.value).padStart(2, "0")}</span><span className="countdown-label">{part.label}</span></li>)}
    </ol>
  </div>;
}
