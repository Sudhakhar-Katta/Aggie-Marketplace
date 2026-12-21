/**
 * Early sellers mode: before launch, signed-in UC Davis students can list furniture, but browsing and buying
 * (Browse, Discover, Saved, other people's listings) stay closed until the launch time. Pure and unit-tested.
 *
 * Set in apphosting.yaml (BUILD and RUNTIME, because Next inlines NEXT_PUBLIC_ values when it builds):
 * - NEXT_PUBLIC_LAUNCH_AT: when browsing opens, as an ISO time with its offset, e.g. "2027-01-11T00:00:00-08:00".
 *   The site opens by itself at that moment, with no deploy.
 * - NEXT_PUBLIC_LAUNCH_MODE: "auto" (default: follow the date), "early" (keep browsing closed even after the date,
 *   e.g. until there are enough listings) or "open" (open now, whatever the date says).
 * With no launch time set (local dev, tests, preview), the site is open.
 */

export type LaunchMode = "auto" | "early" | "open";

export interface LaunchConfig {
  /** When browsing opens (ms since epoch), or null when no valid time is set. */
  launchAt: number | null;
  mode: LaunchMode;
}

/** The time zone the date is shown in: the campus's. */
export const LAUNCH_TIME_ZONE = "America/Los_Angeles";

/** An ISO date-time with an explicit offset or Z, so the moment never depends on the server's time zone. */
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function parseLaunchConfig(launchAt: string | undefined, mode: string | undefined): LaunchConfig {
  const raw = launchAt?.trim() ?? "";
  const time = ISO_WITH_OFFSET.test(raw) ? Date.parse(raw) : NaN;
  const cleanMode = (mode ?? "").trim().toLowerCase();
  return {
    launchAt: Number.isFinite(time) ? time : null,
    mode: cleanMode === "early" || cleanMode === "open" ? cleanMode : "auto",
  };
}

/** True while selling is open but browsing isn't. */
export function isEarly(config: LaunchConfig, now: number): boolean {
  if (config.mode === "open") return false;
  if (config.mode === "early") return true;
  return config.launchAt !== null && now < config.launchAt;
}

/** Milliseconds until the date flips the site open, or null when nothing will change by itself. */
export function msUntilOpen(config: LaunchConfig, now: number): number | null {
  if (config.mode !== "auto" || config.launchAt === null || now >= config.launchAt) return null;
  return config.launchAt - now;
}

const format = (time: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: LAUNCH_TIME_ZONE, ...options }).format(time);

/** "Monday, January 11", or "soon" when no date is set (e.g. mode "early" with no time). */
export function launchDayLabel(config: LaunchConfig): string {
  return config.launchAt === null ? "soon" : format(config.launchAt, { weekday: "long", month: "long", day: "numeric" });
}

/** "Jan 11", for tight spaces. */
export function launchShortLabel(config: LaunchConfig): string {
  return config.launchAt === null ? "soon" : format(config.launchAt, { month: "short", day: "numeric" });
}

/** "JAN 11", the big date on the landing page; null without a date. */
export function launchBigDate(config: LaunchConfig): string | null {
  return config.launchAt === null ? null : launchShortLabel(config).toUpperCase();
}

/** The site's config, read once. Each name is written out in full so Next can inline it. */
export const launchConfig: LaunchConfig = parseLaunchConfig(process.env.NEXT_PUBLIC_LAUNCH_AT, process.env.NEXT_PUBLIC_LAUNCH_MODE);
