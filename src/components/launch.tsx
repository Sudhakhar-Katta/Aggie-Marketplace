"use client";
import { useEffect, useState } from "react";
import { isEarly, launchConfig, launchDayLabel, launchShortLabel, msUntilOpen } from "@/lib/launch";
import { useMarketplace } from "./marketplace-provider";

/** setTimeout can't wait longer than about 24.8 days; past that it fires at once. */
const MAX_TIMEOUT = 2_147_483_647;

/**
 * Early sellers mode (src/lib/launch.ts). `early`: the site hasn't opened. `closed`: browsing is closed for this
 * visitor (real moderators, not the preview visitor, can still look at everything, so they can check listings before launch).
 * Flips by itself at the launch time, without a reload.
 */
export function useLaunch() {
  const { admin, demo, listings, uid } = useMarketplace();
  const [early, setEarly] = useState(() => isEarly(launchConfig, Date.now()));
  useEffect(() => {
    const wait = msUntilOpen(launchConfig, Date.now());
    setEarly(isEarly(launchConfig, Date.now()));
    if (wait === null) return;
    const timer = window.setTimeout(() => setEarly(isEarly(launchConfig, Date.now())), Math.min(wait + 50, MAX_TIMEOUT));
    return () => window.clearTimeout(timer);
  }, []);
  // A real count of what's up so far (members can read listings; visitors can't, so it's 0 for them and not shown).
  const listed = listings.filter(item => item.status === "available" && !item.hidden).length;
  const ownListed = listings.filter(item => item.ownerId === uid).length;
  return { early, closed: early && !(admin && !demo), day: launchDayLabel(launchConfig), short: launchShortLabel(launchConfig), listed, ownListed };
}

/** "12 pieces listed so far." Only when there's something to count. */
export function listedLine(listed: number): string {
  return listed === 0 ? "Be one of the first to list." : `${listed} ${listed === 1 ? "piece" : "pieces"} listed so far.`;
}

/** The thin band under the top bar while selling is open early. */
export function EarlyBanner() {
  const { early, closed, day } = useLaunch();
  if (!early) return null;
  return <div className="early-banner"><span><strong>Early sellers:</strong> list now. Browsing opens {day}.{closed ? "" : " As a moderator, you can already see everything."}</span></div>;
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
