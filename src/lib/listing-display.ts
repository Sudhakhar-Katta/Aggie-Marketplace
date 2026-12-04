import type { Listing } from "./domain.ts";

/**
 * Display-only helpers for listing cards and pages. They never change stored data: search, sorting,
 * moderation and messages keep using the listing exactly as saved.
 *
 * Demo listings on the live site carry their marking in the data ("Demo — not for sale: …" titles and a
 * "Demo listing. This item isn't for sale." sentence). Cards show that marking as a "Demo" badge instead, so
 * every demo title doesn't start with the same words. They stay clearly marked wherever they appear.
 */
const DEMO_TITLE_PREFIX = /^\s*demo\s*[—–-]+\s*not\s+for\s+sale\s*[:.\-—–]?\s*/i;
const DEMO_DESCRIPTION_SENTENCE = /\s*demo listing\.\s*this item isn[’']t for sale\.\s*/i;
/** Owner ids used by the demo-data loaders (prompt 4: `demo-seller-1` … `demo-seller-4`). */
const DEMO_OWNER = /^demo-seller(-|$)/;

type DemoFields = Pick<Listing, "title" | "description" | "ownerId">;

export function isDemoListing(listing: DemoFields): boolean {
  return DEMO_TITLE_PREFIX.test(listing.title) || DEMO_DESCRIPTION_SENTENCE.test(listing.description) || DEMO_OWNER.test(listing.ownerId);
}

/** The title without the demo prefix. Falls back to the stored title if nothing would be left. */
export function displayTitle(listing: Pick<Listing, "title">): string {
  const stripped = listing.title.replace(DEMO_TITLE_PREFIX, "").trim();
  if (!stripped) return listing.title.trim();
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

/** The description without the demo sentence (the Demo badge and note say it instead). */
export function displayDescription(listing: Pick<Listing, "description">): string {
  const stripped = listing.description.replace(DEMO_DESCRIPTION_SENTENCE, match => match.includes("\n") ? "\n" : " ").trim();
  return stripped || listing.description.trim();
}

/** "Listed today", "Listed yesterday", "Listed 4 days ago", "Listed 3 weeks ago", or "" for a missing or future date. */
export function listedAgo(createdAt: number, now: number = Date.now()): string {
  if (!Number.isFinite(createdAt) || createdAt <= 0 || createdAt > now + 60_000) return "";
  const day = 86_400_000;
  const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
  const days = Math.max(0, Math.ceil((startOfToday.getTime() - createdAt) / day));
  if (createdAt >= startOfToday.getTime()) return "Listed today";
  if (days <= 1) return "Listed yesterday";
  if (days < 14) return `Listed ${days} days ago`;
  if (days < 60) return `Listed ${Math.floor(days / 7)} weeks ago`;
  const months = Math.floor(days / 30);
  return `Listed ${months} months ago`;
}
