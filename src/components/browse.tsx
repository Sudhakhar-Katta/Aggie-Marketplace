"use client";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { browseListings, defaultFilters, type Filters } from "@/lib/domain";
import { onboardingToFilters } from "@/lib/onboarding";
import { FilterControls } from "./filter-controls";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, EmptyState, Icon, FurnitureGrid, Shell } from "./ui";
import { SetupFilterChip } from "./setup-filter-chip";

// Bento category tiles (DESIGN.md). Free filters by price and never touches the category, and vice versa.
const categoryTiles: { label: string; kind: "category" | "free"; image?: string }[] = [
  { label: "Seating", kind: "category", image: "/images/sofa.png" },
  { label: "Desks & tables", kind: "category", image: "/images/desk.png" },
  { label: "Beds", kind: "category", image: "/images/bed.png" },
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

export function BrowsePage({ savedOnly = false, embedded = false }: { savedOnly?: boolean; embedded?: boolean }) {
  const { listings, saved, blocked, onboarding, demoExchanges } = useMarketplace();
  const [filters, setFilters] = useState<Filters>(() => ({ ...defaultFilters, ...onboardingToFilters(onboarding) }));
  const seedSearch = useCallback((search: string) => setFilters(current => ({ ...current, search })), []);
  const [showFilters, setShowFilters] = useState(false);
  // Apply saved setup defaults once they load (a member's profile snapshot arrives after mount).
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !onboarding) return;
    seeded.current = true;
    setFilters(current => ({ ...current, ...onboardingToFilters(onboarding) }));
  }, [onboarding]);
  const update = (value: Partial<Filters>) => setFilters(current => ({ ...current, ...value }));
  const reset = () => setFilters(defaultFilters);
  const resetSetupFilters = () => setFilters(current => ({ ...current, maxPrice: null, area: "", condition: "" }));
  const visible = browseListings(listings, filters, { saved, blocked, savedOnly, soldExamples: new Set(demoExchanges.map(item => item.listingId)) });
  const activeFilters = Number(filters.category !== "All furniture") + Number(filters.maxPrice !== null) + Number(Boolean(filters.condition)) + Number(Boolean(filters.area));
  // Saved with nothing saved yet: no search, filters or sort to fiddle with, just the empty state.
  const savedEmpty = savedOnly && saved.length === 0;
  const findsLabel = savedOnly ? (visible.length === 1 ? "saved find" : "saved finds") : (visible.length === 1 ? "find" : "finds");
  const closeFilters = () => setShowFilters(false);
  const content = <div className={`${embedded ? "browse-embedded" : "page-container"} browse-page ${savedOnly ? "saved-page" : ""} ${showFilters ? "filters-expanded" : ""}`}>
    {!savedOnly && <Suspense><SearchFromUrl onQuery={seedSearch} /></Suspense>}
    {!embedded && <header className="browse-intro">
      <h1>{savedOnly ? "Saved" : "Find your kind of furniture"}</h1>
      <p>{savedOnly ? (savedEmpty ? "Furniture you heart shows up here." : `${saved.length} ${saved.length === 1 ? "piece" : "pieces"} you're keeping an eye on.`) : "Secondhand pieces from UC Davis students, picked up around Davis."}</p>
    </header>}
    <section id="furniture" className="browse-section" aria-label={savedOnly ? "Saved furniture" : "Browse furniture"}>
      {!savedEmpty && <div className="search-row"><label className="search-box"><Icon name="search" size={20} /><span className="sr-only">Search furniture</span><input placeholder={savedOnly ? "Search your saved furniture" : "Search desks, chairs, lamps…"} type="search" value={filters.search} onChange={event => update({ search: event.target.value })} />{filters.search && <button aria-label="Clear search" onClick={() => update({ search: "" })}><Icon name="close" size={18} /></button>}</label><button className={`button filter-toggle ${showFilters ? "active" : ""}`} aria-expanded={showFilters} aria-controls="marketplace-filters" onClick={() => setShowFilters(current => !current)}><Icon name="filter" size={18} />Filters{activeFilters > 0 && <span className="count">{activeFilters}</span>}</button></div>}
      {!savedOnly && !embedded && <div className="category-tiles" role="group" aria-label="Shop by category">
        {categoryTiles.map(tile => {
          const pressed = tile.kind === "free" ? filters.maxPrice === 0 : filters.category === tile.label;
          return <button key={tile.label} type="button" className={`category-tile${tile.kind === "free" ? " is-free" : ""}`} aria-pressed={pressed} aria-label={tile.kind === "free" ? "Free furniture" : undefined}
            onClick={() => tile.kind === "free" ? update({ maxPrice: pressed ? null : 0 }) : update({ category: pressed ? "All furniture" : tile.label })}>
            {tile.image ? <Image src={tile.image} alt="" fill sizes="(max-width: 767px) 45vw, 25vw" /> : <Icon name="leaf" size={30} />}
            <span>{tile.label}</span>
          </button>;
        })}
      </div>}
      {!savedEmpty && <div className="budget-row" role="group" aria-label="Budget">{[{ label: "All prices", value: null }, { label: "Free", value: 0 }, { label: "Under $25", value: 25 }, { label: "Under $50", value: 50 }, { label: "Under $100", value: 100 }].map(budget => <button key={budget.label} className={`chip ${filters.maxPrice === budget.value ? "selected" : ""}`} aria-pressed={filters.maxPrice === budget.value} onClick={() => update({ maxPrice: budget.value })}>{filters.maxPrice === budget.value && <Icon name="check" size={15} />}{budget.label}</button>)}</div>}
      <SetupFilterChip onboarding={onboarding} current={{ maxPrice: filters.maxPrice, area: filters.area, condition: filters.condition }} onReset={resetSetupFilters} />
      <div className="market-layout">{!savedEmpty && <aside id="marketplace-filters" className={`filters-sidebar ${showFilters ? "is-open" : ""}`} aria-label="Furniture filters"><FilterControls filters={filters} update={update} reset={reset} onClose={closeFilters} /><button type="button" className="button primary sheet-done" onClick={closeFilters}>Show {visible.length} {visible.length === 1 ? "result" : "results"}</button></aside>}{showFilters && <div className="filter-backdrop sheet-backdrop" aria-hidden="true" onClick={closeFilters} />}<div className="market-results">{!savedEmpty && <div className="results-toolbar"><p><strong>{visible.length}</strong> {findsLabel}</p><label className="sort-label">Sort by<select value={filters.sort} onChange={event => update({ sort: event.target.value as Filters["sort"] })}><option value="recommended">Recommended</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="newest">Newest first</option></select></label></div>}
        <h2 className="sr-only">{savedOnly ? "Saved furniture" : "Results"}</h2><AccessGate>{visible.length ? <FurnitureGrid listings={visible} areaFixed={Boolean(filters.area)} /> : <EmptyState icon={savedOnly ? "heart" : "search"} title={savedEmpty ? "Your next favorite is out there." : "No furniture matches just yet."} action={savedEmpty ? <Link href="/browse" className="button primary">Explore furniture<Icon name="arrow" size={18} /></Link> : <button onClick={reset} className="button primary">Clear filters</button>}>{savedEmpty ? "Tap the heart on any listing to keep it here for later." : "Try a different search or loosen a filter to see more finds."}</EmptyState>}</AccessGate>
        {!savedOnly && <Link href="/discover" className="discover-prompt"><span className="discover-prompt-icon"><Icon name="sparkles" size={22} /></span><span><strong>Not sure what you want?</strong> Compare a few pieces in Discover and we'll learn your taste.</span><Icon name="arrow" size={20} /></Link>}
      </div></div>
    </section>
  </div>;
  return embedded ? content : <Shell>{content}</Shell>;
}
