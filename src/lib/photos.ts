import cleaned from "./clean-photos.json" with { type: "json" };
import type { Listing } from "./domain.ts";

/**
 * Lead photos on ivory (DESIGN.md "Photos"). A cleaned photo is the seller's own first photo with the background
 * removed and the item placed on an ivory 4:5 tile; the item's pixels are never retouched. When no cleaned copy
 * exists (the cutout failed its quality checks, or it hasn't been made yet), the seller's photo is shown whole on
 * the same ivory tile instead. The seller's originals always stay on the listing, right after the cleaned one.
 */
export type PhotoKind = "cleaned" | "seller";
export interface ListingPhoto { src: string; kind: PhotoKind }

const cleanedBySource: Record<string, string> = cleaned;

/** The cleaned copy of a seller photo, if one was made. */
export function cleanedPhoto(source: string | undefined): string | undefined {
  return source ? cleanedBySource[source] : undefined;
}

/** Every photo a buyer can see, in order: the cleaned lead photo (if any), then each seller photo, uncropped. */
export function listingPhotos(listing: Pick<Listing, "imageUrls">): ListingPhoto[] {
  const seller = listing.imageUrls.filter(url => url.trim().length > 0).map(src => ({ src, kind: "seller" as const }));
  const clean = cleanedPhoto(seller[0]?.src);
  return clean ? [{ src: clean, kind: "cleaned" }, ...seller] : seller;
}

/** The photo shown on tiles in Browse, Discover, Saved and picks. */
export function leadPhoto(listing: Pick<Listing, "imageUrls">): ListingPhoto | undefined {
  return listingPhotos(listing)[0];
}
