"use client";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { browseListings, defaultFilters, type Filters } from "@/lib/domain";
import { onboardingToFilters } from "@/lib/onboarding";
import { ActiveFilters, FilterBar } from "./filter-bar";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, EmptyState, Icon, FurnitureGrid, Shell } from "./ui";

// Bento category tiles (DESIGN.md). Free filters by price and never touches the category, and vice versa.
// The photos are small pre-cut WebP files (public/images/tiles, ~20 KB) served as they are, not through the image
// optimizer. The Beds tile was blank on the live site when these went through the optimizer as 2 MB PNGs
// (the exact cause there is unconfirmed; it renders locally).
const categoryTiles: { label: string; kind: "category" | "free"; image?: string }[] = [
  { label: "Seating", kind: "category", image: "/images/tiles/sofa.webp" },
  { label: "Desks & tables", kind: "category", image: "/images/tiles/desk.webp" },
  { label: "Beds", kind: "category", image: "/images/tiles/bed.webp" },
  { label: "Free", kind: "free" },
];

/**
 * Reads `?q=` and hands it to Browse. It renders nothing and sits in its own <Suspense>: in a prerendered route,
 * everything inside the boundary around `useSearchParams` is left out of the first HTML and drawn by the browser.
 */
function SearchFromUrl({ onQuery }: { onQuery: (query: string) => void }) {
  const query = useSearchParams().get("q") ?? "";
  // Before paint, so arriving with a search never shows the unfiltered results first.
  useLayoutEffect(() => { if (query) onQuery(query); }, [query, onQuery]);
  return null;
}

/** More saved pieces than this and Saved gets search, filters and sort; fewer, and it's just the cards. */
const SAVED_TOOLS_FROM = 7;

export function BrowsePage({ savedOnly = false, embedded = false }: { savedOnly?: boolean; embedded?: boolean }) {
  const { listings, saved, blocked, onboarding, demoExchanges } = useMarketplace();
  // Saved never applies the onboarding setup: everything you saved always shows.
  const setup = savedOnly ? { maxPrice: null, area: "", condition: "" } : onboardingToFilters(onboarding);
  const [filters, setFilters] = useState<Filters>(() => ({ ...defaultFilters, ...setup }));
  const seedSearch = useCallback((search: string) => setFilters(current => ({ ...current, search })), []);
  // Apply saved setup defaults once they load (a member's profile snapshot arrives after mount).
  const seeded = useRef(false);
  useEffect(() => {
    if (savedOnly || seeded.current || !onboarding) return;
    seeded.current = true;
    setFilters(current => ({ ...current, ...onboardingToFilters(onboarding) }));
  }, [onboarding, savedOnly]);
  const update = (value: Partial<Filters>) => setFilters(current => ({ ...current, ...value }));
  const clearAll = () => setFilters(current => ({ ...defaultFilters, search: current.search, sort: current.sort }));
  const resetEverything = () => setFilters(current => ({ ...defaultFilters, sort: current.sort }));
  const resetToSetup = () => setFilters(current => ({ ...current, minPrice: null, ...setup }));
  const visible = browseListings(listings, filters, { saved, blocked, savedOnly, soldExamples: new Set(demoExchanges.map(item => item.listingId)) });
  // Saved with only a few pieces: no search, filters or sort to fiddle with, just the cards.
  const savedEmpty = savedOnly && saved.length === 0;
  const tools = !savedOnly || saved.length >= SAVED_TOOLS_FROM;
  const resultLabel = `${visible.length} ${visible.length === 1 ? "result" : "results"}`;
  const sort = <label className="sort-label">Sort by<select value={filters.sort} onChange={event => update({ sort: event.target.value as Filters["sort"] })}><option value="recommended">Recommended</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="newest">Newest first</option></select></label>;
  const content = <div className={`${embedded ? "browse-embedded" : "page-container"} browse-page ${savedOnly ? "saved-page" : ""}`}>
    {!savedOnly && <Suspense><SearchFromUrl onQuery={seedSearch} /></Suspense>}
    {!embedded && <header className="browse-intro">
      <h1>{savedOnly ? "Saved" : "Find your kind of furniture"}</h1>
      <p>{savedOnly ? (savedEmpty ? "Furniture you heart shows up here." : `${saved.length} ${saved.length === 1 ? "piece" : "pieces"} you're keeping an eye on.`) : "Secondhand pieces from UC Davis students, picked up around Davis."}</p>
    </header>}
    <section id="furniture" className="browse-section" aria-label={savedOnly ? "Saved furniture" : "Browse furniture"}>
      {tools && <FilterBar filters={filters} update={update} reset={resetEverything} doneLabel={`Show ${resultLabel}`}
        search={{ value: filters.search, onChange: search => update({ search }), placeholder: savedOnly ? "Search your saved furniture" : "Search desks, chairs, lamps…" }} />}
      {!savedOnly && !embedded && <div className="category-tiles" role="group" aria-label="Shop by category">
        {categoryTiles.map(tile => {
          const pressed = tile.kind === "free" ? filters.maxPrice === 0 : filters.category === tile.label;
          return <button key={tile.label} type="button" className={`category-tile${tile.kind === "free" ? " is-free" : ""}`} aria-pressed={pressed} aria-label={tile.kind === "free" ? "Free furniture" : undefined}
            onClick={() => tile.kind === "free" ? update({ minPrice: null, maxPrice: pressed ? null : 0 }) : update({ category: pressed ? "All furniture" : tile.label as Filters["category"] })}>
            {tile.image ? <Image src={tile.image} alt="" fill unoptimized /> : <Icon name="leaf" size={30} />}
            <span>{tile.label}</span>
          </button>;
        })}
      </div>}
      {tools && <ActiveFilters filters={filters} update={update} setup={setup} onClearAll={clearAll} onResetToSetup={resetToSetup}
        trailing={<><p className="result-count" aria-live="polite">{savedOnly ? "" : resultLabel}</p>{sort}</>} />}
      <div className="market-results">
        <h2 className="sr-only">{savedOnly ? "Saved furniture" : "Results"}</h2><AccessGate>{visible.length ? <FurnitureGrid listings={visible} areaFixed={Boolean(filters.area)} /> : <EmptyState icon={savedOnly ? "heart" : "search"} title={savedEmpty ? "Your next favorite is out there." : "No furniture matches just yet."} action={savedEmpty ? <Link href="/browse" className="button primary">Explore furniture<Icon name="arrow" size={18} /></Link> : <button onClick={resetEverything} className="button primary">Clear filters</button>}>{savedEmpty ? "Tap the heart on any listing to keep it here for later." : "Try a different search or loosen a filter to see more."}</EmptyState>}</AccessGate>
        {/* A short Saved list ends with a next step instead of empty space. */}
        {savedOnly && !savedEmpty && saved.length <= 3 && <div className="saved-next"><p>Keep looking: the more you save, the easier it is to choose.</p><div><Link href="/browse" className="button">Browse furniture</Link><Link href="/discover" className="button">Compare in Discover<Icon name="arrow" size={16} /></Link></div></div>}
        {!savedOnly && <Link href="/discover" className="discover-prompt"><span className="discover-prompt-icon"><Icon name="sparkles" size={22} /></span><span><strong>Not sure what you want?</strong> Compare a few pieces in Discover and we'll learn your taste.</span><Icon name="arrow" size={20} /></Link>}
      </div>
    </section>
  </div>;
  return embedded ? content : <Shell>{content}</Shell>;
}
