"use client";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { browseListings, categories, defaultFilters, filtersFromQuery, filtersToQuery, priceLabel, savedUnavailable, type Filters } from "@/lib/domain";
import { onboardingToFilters } from "@/lib/onboarding";
import { FilterControls } from "./filter-controls";
import { useMarketplace } from "./marketplace-provider";
import { useLaunch } from "./launch";
import { OpensSoon } from "./opens-soon";
import { AccessGate, EmptyState, Icon, FurnitureGrid, Shell, TilePhoto } from "./ui";
import { SetupFilterChip } from "./setup-filter-chip";

/** Where Browse or /saved was last, and when it was left, so a listing page can send the student straight back. */
export const BROWSE_RETURN_KEY = "aggie-browse-return";
export interface BrowseReturn { path: string; leftAt: number }

/**
 * Reads the query string and hands it to Browse. It renders nothing and sits in its own <Suspense>: in a prerendered
 * route, everything inside the boundary around `useSearchParams` is left out of the first HTML and drawn by the browser.
 */
function FiltersFromUrl({ onQuery }: { onQuery: (query: string) => void }) {
  const query = useSearchParams().toString();
  // Before paint, so arriving with a search never shows the unfiltered results first.
  useLayoutEffect(() => { onQuery(query); }, [query, onQuery]);
  return null;
}

/** Before launch (early sellers mode), Browse and Saved say when browsing opens instead. */
export function BrowsePage(props: { savedOnly?: boolean; embedded?: boolean }) {
  const { closed } = useLaunch();
  return closed ? <OpensSoon /> : <BrowseContent {...props} />;
}

function BrowseContent({ savedOnly = false, embedded = false }: { savedOnly?: boolean; embedded?: boolean }) {
  const { listings, saved, blocked, onboarding, demoExchanges, listingsError, retryListings, toggleSave, notify } = useMarketplace();
  // /saved shows everything saved, so the saved setup (budget, area, condition) only seeds Browse.
  const seed = useMemo<Filters>(() => savedOnly ? defaultFilters : { ...defaultFilters, ...onboardingToFilters(onboarding) }, [savedOnly, onboarding]);
  const seedRef = useRef(seed);
  const [filters, setFilters] = useState<Filters>(seed);
  // The query string last read from or written to the address bar ("" = none). null until the URL has been read.
  const lastQuery = useRef<string | null>(null);
  const [urlReady, setUrlReady] = useState(false);
  const onQuery = useCallback((query: string) => {
    setUrlReady(true);
    if (query === lastQuery.current) return; // our own write coming back
    const first = lastQuery.current === null;
    lastQuery.current = query;
    // Arriving with no query: the seed is already applied, and the student may have started typing before this ran.
    if (first && !query) return;
    setFilters(filtersFromQuery(query, seedRef.current));
  }, []);
  // Apply saved setup defaults once they load (a member's profile snapshot arrives after mount), under the URL's values.
  useEffect(() => {
    if (seedRef.current === seed) return;
    seedRef.current = seed;
    // The setup only seeds budget, area and condition, so keep whatever the student has typed or picked meanwhile.
    setFilters(current => ({ ...filtersFromQuery(lastQuery.current ?? "", seed), search: current.search, category: current.category, sort: current.sort }));
  }, [seed]);
  // Keep the filters in the URL (replacing, not adding, history entries), so Back from a listing restores them.
  const currentPath = useRef("");
  useEffect(() => {
    if (embedded || !urlReady) return;
    const query = filtersToQuery(filters, seed);
    currentPath.current = `${window.location.pathname}${query ? `?${query}` : ""}`;
    if (query === lastQuery.current) return;
    lastQuery.current = query;
    window.history.replaceState(null, "", currentPath.current);
  }, [filters, seed, urlReady, embedded]);
  useEffect(() => {
    if (embedded) return;
    return () => {
      if (!currentPath.current) return;
      try { sessionStorage.setItem(BROWSE_RETURN_KEY, JSON.stringify({ path: currentPath.current, leftAt: Date.now() } satisfies BrowseReturn)); }
      catch { /* Storage is unavailable: the listing page links to /browse instead. */ }
    };
  }, [embedded]);

  const [showFilters, setShowFilters] = useState(false);
  const update = (value: Partial<Filters>) => setFilters(current => ({ ...current, ...value }));
  const reset = () => setFilters(defaultFilters);
  const resetSetupFilters = () => setFilters(current => ({ ...current, maxPrice: null, area: "", condition: "" }));
  const soldExamples = useMemo(() => new Set(demoExchanges.map(item => item.listingId)), [demoExchanges]);
  const visible = browseListings(listings, filters, { saved, blocked, savedOnly, soldExamples });
  // /saved also lists saved pieces that were reserved or sold since, so they don't just disappear.
  const unavailable = savedOnly ? savedUnavailable(listings, filters, { saved, blocked, soldExamples }) : [];
  const shownCount = visible.length + unavailable.length;
  const savedTotal = savedOnly ? browseListings(listings, defaultFilters, { saved, blocked, savedOnly, soldExamples }).length + savedUnavailable(listings, defaultFilters, { saved, blocked, soldExamples }).length : 0;
  const activeFilters = Number(filters.category !== "All furniture") + Number(filters.maxPrice !== null) + Number(Boolean(filters.condition)) + Number(Boolean(filters.area));
  // Saved with nothing saved yet: no search, filters or sort to fiddle with, just the empty state.
  const savedEmpty = savedOnly && savedTotal === 0;
  const findsLabel = savedOnly ? (shownCount === 1 ? "saved find" : "saved finds") : (visible.length === 1 ? "find" : "finds");
  const nothingListed = !listings.some(item => item.status === "available" && !item.hidden);

  // Phone: the filters open as a sheet over the page, so they behave like a dialog there (focus in, Escape, focus back).
  const sheet = useRef<HTMLElement>(null);
  const [isSheet, setIsSheet] = useState(false);
  const closeFilters = () => setShowFilters(false);
  useEffect(() => {
    if (!showFilters) { setIsSheet(false); return; }
    const phone = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsSheet(phone.matches);
    sync(); phone.addEventListener("change", sync);
    return () => phone.removeEventListener("change", sync);
  }, [showFilters]);
  useEffect(() => {
    if (!isSheet) return;
    const previous = document.activeElement as HTMLElement | null;
    sheet.current?.querySelector<HTMLElement>("button,input,select")?.focus();
    return () => { previous?.focus(); };
  }, [isSheet]);
  const sheetKeys = (event: React.KeyboardEvent) => {
    if (!isSheet) return;
    if (event.key === "Escape") { event.preventDefault(); closeFilters(); return; }
    if (event.key !== "Tab") return;
    const items = sheet.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input,select");
    if (!items?.length) return;
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  const tabs = categories;
  const loadError = listingsError && !listings.length;
  const results = loadError ? <EmptyState title="Couldn’t load furniture." action={<button type="button" className="button primary" onClick={retryListings}>Try again</button>}>Check your connection and try again.</EmptyState>
    : shownCount ? <>{visible.length > 0 && <FurnitureGrid listings={visible} />}
      {unavailable.length > 0 && <section className="saved-unavailable" aria-labelledby="saved-unavailable">
        <div className="section-head"><h2 id="saved-unavailable">No longer available</h2></div>
        <p className="field-help">Reserved pieces may come back if the pickup falls through.</p>
        <ul className="dashboard-list">{unavailable.map(item => <li key={item.id} className="dashboard-row">
          <Link className="dashboard-row-main" href={`/listings/${item.id}`}>
            <span className="dashboard-row-thumb"><TilePhoto listing={item} sizes="64px" label={false} /></span>
            <span><span className="dashboard-row-title">{item.title}</span><span className="dashboard-row-meta">{priceLabel(item.price)}</span></span>
          </Link>
          <span className={`status-badge is-${item.status}`}>{item.status === "reserved" ? "Reserved" : "Sold"}</span>
          <button type="button" className="text-button" aria-label={`Remove ${item.title} from saved`} onClick={() => toggleSave(item.id).catch(error => notify(error.message))}>Remove</button>
        </li>)}</ul>
      </section>}</>
    : !savedOnly && nothingListed ? <EmptyState title="Nothing listed yet." action={<Link href="/sell" className="button primary">Sell an item</Link>}>The marketplace is new. Moving out? Your listing could be the first one students see.</EmptyState>
    : savedEmpty ? <EmptyState title="Nothing saved yet." action={<Link href="/browse" className="button primary">Browse furniture</Link>}>Tap the heart on any listing to keep it here.</EmptyState>
    : <EmptyState title="Nothing matches yet." action={<button type="button" onClick={reset} className="button primary">Clear filters</button>}>{savedOnly ? "None of your saved pieces match. Try a different search, or loosen a filter." : "Try a different search, or loosen a filter."}</EmptyState>;

  const content = <div className={`${embedded ? "browse-embedded" : "page-container"} browse-page ${savedOnly ? "saved-page" : ""} ${showFilters ? "filters-expanded" : ""}`}>
    {!embedded && <Suspense><FiltersFromUrl onQuery={onQuery} /></Suspense>}
    {!embedded && <header className="browse-intro">
      <h1>{savedOnly ? "Saved" : "Browse"}</h1>
      <p>{savedOnly ? (savedEmpty ? "Pieces you save show up here." : `${savedTotal} ${savedTotal === 1 ? "piece" : "pieces"} you’re keeping an eye on.`) : `${visible.length} ${visible.length === 1 ? "item" : "items"} near campus`}</p>
    </header>}
    <section id="furniture" className="browse-section" aria-label={savedOnly ? "Saved furniture" : "Browse furniture"}>
      {!savedOnly && !embedded && <div className="category-tabs" role="group" aria-label="Category">
        {tabs.map(category => <button key={category} type="button" className="category-tab" aria-pressed={filters.category === category} onClick={() => update({ category })}>{category === "All furniture" ? "All" : category}</button>)}
      </div>}
      {!savedEmpty && <div className="search-row"><label className="search-box browse-search"><Icon name="search" size={18} /><span className="sr-only">Search furniture</span><input placeholder={savedOnly ? "Search your saved furniture" : "Search desks, chairs, lamps"} type="search" value={filters.search} onChange={event => update({ search: event.target.value })} />{filters.search && <button type="button" aria-label="Clear search" onClick={() => update({ search: "" })}><Icon name="close" size={16} /></button>}</label><button type="button" className={`button filter-toggle ${showFilters ? "active" : ""}`} aria-expanded={showFilters} aria-controls="marketplace-filters" onClick={() => setShowFilters(current => !current)}>Filters{activeFilters > 0 && <span className="count">{activeFilters}</span>}</button><label className="sort-label">Sort by<select value={filters.sort} onChange={event => update({ sort: event.target.value as Filters["sort"] })}><option value="recommended">Recommended</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="newest">Newest first</option></select></label></div>}
      {!savedOnly && <SetupFilterChip onboarding={onboarding} current={{ maxPrice: filters.maxPrice, area: filters.area, condition: filters.condition }} onReset={resetSetupFilters} />}
      <div className="market-layout">{!savedEmpty && <aside id="marketplace-filters" ref={sheet} role={isSheet ? "dialog" : undefined} aria-modal={isSheet ? true : undefined} className={`filters-sidebar ${showFilters ? "is-open" : ""}`} aria-label="Furniture filters" onKeyDown={sheetKeys}><FilterControls filters={filters} update={update} reset={reset} onClose={closeFilters} /><button type="button" className="button primary sheet-done" onClick={closeFilters}>Show {shownCount} {shownCount === 1 ? "result" : "results"}</button></aside>}{showFilters && <div className="filter-backdrop sheet-backdrop" aria-hidden="true" onClick={closeFilters} />}<div className="market-results">{!savedEmpty && !loadError && <div className="results-toolbar"><p><strong>{shownCount}</strong> {findsLabel}</p></div>}
        <h2 className="sr-only">{savedOnly ? "Saved furniture" : "Results"}</h2><AccessGate>{results}</AccessGate>
        {!savedOnly && <p className="discover-prompt">Not sure what you want? <Link href="/discover" className="text-link">Compare a few pieces in Discover</Link></p>}
      </div></div>
    </section>
  </div>;
  return embedded ? content : <Shell>{content}</Shell>;
}
