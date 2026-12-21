"use client";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { browseListings, categories, defaultFilters, type Filters } from "@/lib/domain";
import { onboardingToFilters } from "@/lib/onboarding";
import { FilterControls } from "./filter-controls";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, EmptyState, Icon, FurnitureGrid, Shell } from "./ui";
import { SetupFilterChip } from "./setup-filter-chip";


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
  const tabs = categories;
  const content = <div className={`${embedded ? "browse-embedded" : "page-container"} browse-page ${savedOnly ? "saved-page" : ""} ${showFilters ? "filters-expanded" : ""}`}>
    {!savedOnly && <Suspense><SearchFromUrl onQuery={seedSearch} /></Suspense>}
    {!embedded && <header className="browse-intro">
      <h1>{savedOnly ? "Saved" : "Browse"}</h1>
      <p>{savedOnly ? (savedEmpty ? "Pieces you save show up here." : `${saved.length} ${saved.length === 1 ? "piece" : "pieces"} you’re keeping an eye on.`) : `${visible.length} ${visible.length === 1 ? "item" : "items"} near campus`}</p>
    </header>}
    <section id="furniture" className="browse-section" aria-label={savedOnly ? "Saved furniture" : "Browse furniture"}>
      {!savedOnly && !embedded && <div className="category-tabs" role="group" aria-label="Category">
        {tabs.map(category => <button key={category} type="button" className="category-tab" aria-pressed={filters.category === category} onClick={() => update({ category })}>{category === "All furniture" ? "All" : category}</button>)}
      </div>}
      {!savedEmpty && <div className="search-row"><label className="search-box"><Icon name="search" size={18} /><span className="sr-only">Search furniture</span><input placeholder={savedOnly ? "Search your saved furniture" : "Search desks, chairs, lamps"} type="search" value={filters.search} onChange={event => update({ search: event.target.value })} />{filters.search && <button type="button" aria-label="Clear search" onClick={() => update({ search: "" })}><Icon name="close" size={16} /></button>}</label><button type="button" className={`button filter-toggle ${showFilters ? "active" : ""}`} aria-expanded={showFilters} aria-controls="marketplace-filters" onClick={() => setShowFilters(current => !current)}>Filters{activeFilters > 0 && <span className="count">{activeFilters}</span>}</button><label className="sort-label">Sort by<select value={filters.sort} onChange={event => update({ sort: event.target.value as Filters["sort"] })}><option value="recommended">Recommended</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="newest">Newest first</option></select></label></div>}
      <SetupFilterChip onboarding={onboarding} current={{ maxPrice: filters.maxPrice, area: filters.area, condition: filters.condition }} onReset={resetSetupFilters} />
      <div className="market-layout">{!savedEmpty && <aside id="marketplace-filters" className={`filters-sidebar ${showFilters ? "is-open" : ""}`} aria-label="Furniture filters"><FilterControls filters={filters} update={update} reset={reset} onClose={closeFilters} /><button type="button" className="button primary sheet-done" onClick={closeFilters}>Show {visible.length} {visible.length === 1 ? "result" : "results"}</button></aside>}{showFilters && <div className="filter-backdrop sheet-backdrop" aria-hidden="true" onClick={closeFilters} />}<div className="market-results">{!savedEmpty && <div className="results-toolbar"><p><strong>{visible.length}</strong> {findsLabel}</p></div>}
        <h2 className="sr-only">{savedOnly ? "Saved furniture" : "Results"}</h2><AccessGate>{visible.length ? <FurnitureGrid listings={visible} /> : !savedOnly && !listings.some(item => item.status === "available" && !item.hidden) ? <EmptyState title="Nothing listed yet." action={<Link href="/sell" className="button primary">Sell an item</Link>}>The marketplace is new. Moving out? Your listing could be the first one students see.</EmptyState> : <EmptyState title={savedEmpty ? "Nothing saved yet." : "Nothing matches yet."} action={savedEmpty ? <Link href="/browse" className="button primary">Browse furniture</Link> : <button type="button" onClick={reset} className="button primary">Clear filters</button>}>{savedEmpty ? "Tap the heart on any listing to keep it here." : "Try a different search, or loosen a filter."}</EmptyState>}</AccessGate>
        {!savedOnly && <p className="discover-prompt">Not sure what you want? <Link href="/discover" className="text-link">Compare a few pieces in Discover</Link></p>}
      </div></div>
    </section>
  </div>;
  return embedded ? content : <Shell>{content}</Shell>;
}
