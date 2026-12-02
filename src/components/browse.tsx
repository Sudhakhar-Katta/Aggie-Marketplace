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
  const content = <div className={`${embedded ? "browse-embedded" : "page-container"} ${savedOnly ? "saved-page" : ""} ${showFilters ? "filters-expanded" : ""}`}>
    {!savedOnly && <Suspense><SearchFromUrl onQuery={seedSearch} /></Suspense>}
    {!savedOnly && !embedded ? <>
      <section className="hero"><div className="hero-copy"><span className="eyebrow"><span className="tiny-dot" />FOR AGGIES, BY AGGIES</span><h1>Make yourself<br />at home.</h1><p>Good furniture deserves a second home.<br className="desktop-break" /> Find yours, right here in Davis.</p><a href="#furniture" className="hero-link">Find your next favorite <Icon name="arrow" size={18} /></a></div><div className="hero-image"><Image src="/images/hero.png" alt="Illustrative student apartment with comfortable secondhand furniture" fill sizes="(max-width: 767px) 45vw, 50vw" priority /><div className="hero-caption"><Icon name="leaf" size={17} />More character. Less cost.</div></div></section>
      <div className="community-strip"><span><Icon name="shield" size={18} />UC Davis students only</span><span><Icon name="pin" size={18} />Find it close to campus</span><span><Icon name="leaf" size={18} />Good for your space. Better for the planet.</span></div>
    </> : savedOnly ? <header className="page-heading"><span className="eyebrow">YOUR SHORTLIST</span><h1>Good finds, kept close.</h1><p>Your saved furniture, all in one place. Ready when you are.</p></header> : null}
    <section id="furniture" className="browse-section" aria-label={savedOnly ? "Saved furniture" : "Browse furniture"}>
      <div className="browse-heading"><div><span className="eyebrow">{savedOnly ? "SAVED FOR LATER" : "SECONDHAND. FIRST CHOICE."}</span><h2>{savedOnly ? "Your saved finds" : "Find your kind of furniture"}</h2></div><span className="location-label"><Icon name="pin" size={16} />Davis, CA</span></div>
      <div className="search-row"><label className="search-box"><Icon name="search" size={20} /><span className="sr-only">Search furniture</span><input placeholder="A desk, a cozy chair, a fresh start…" type="search" value={filters.search} onChange={event => update({ search: event.target.value })} />{filters.search && <button aria-label="Clear search" onClick={() => update({ search: "" })}><Icon name="close" size={18} /></button>}</label><button className={`button filter-toggle ${showFilters ? "active" : ""}`} aria-expanded={showFilters} aria-controls="marketplace-filters" onClick={() => setShowFilters(current => !current)}><Icon name="filter" size={18} />Filters{activeFilters > 0 && <span className="count">{activeFilters}</span>}</button></div>
      <div className="budget-row"><span>Shop your budget</span>{[{ label: "All prices", value: null }, { label: "Free", value: 0 }, { label: "Under $25", value: 25 }, { label: "Under $50", value: 50 }].map(budget => <button key={budget.label} className={`chip ${filters.maxPrice === budget.value ? "selected" : ""}`} aria-pressed={filters.maxPrice === budget.value} onClick={() => update({ maxPrice: budget.value })}>{budget.label === "Free" && <Icon name="leaf" size={14} />}{budget.label}</button>)}</div>
      <SetupFilterChip onboarding={onboarding} current={{ maxPrice: filters.maxPrice, area: filters.area, condition: filters.condition }} onReset={resetSetupFilters} />
      <div className="market-layout"><aside id="marketplace-filters" className={`filters-sidebar ${showFilters ? "is-open" : ""}`} aria-label="Furniture filters"><FilterControls filters={filters} update={update} reset={reset} /></aside><div className="market-results"><div className="results-toolbar"><p><strong>{visible.length}</strong> {savedOnly ? "saved finds" : "good finds"}<span className="results-extra"> near you</span></p><label className="sort-label">Sort by<select value={filters.sort} onChange={event => update({ sort: event.target.value as Filters["sort"] })}><option value="recommended">Recommended</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="newest">Newest first</option></select></label></div>
        <AccessGate>{visible.length ? <FurnitureGrid listings={visible} /> : <EmptyState icon={savedOnly ? "heart" : "search"} title={savedOnly && saved.length === 0 ? "Your next favorite is out there." : "No furniture matches just yet."} action={savedOnly && saved.length === 0 ? <Link href="/browse" className="button primary">Explore furniture<Icon name="arrow" size={18} /></Link> : <button onClick={reset} className="button primary">Clear filters</button>}>{savedOnly && saved.length === 0 ? "Tap the heart on any listing to keep it here for later." : "Try a different search or loosen a filter to see more finds."}</EmptyState>}</AccessGate>
        {!savedOnly && <div className="discover-prompt"><span className="discover-prompt-icon"><Icon name="sparkles" size={23} /></span><div><h3>A good match is a swipe away.</h3><p>Meet furniture you might love in Discover.</p></div><Link href="/discover" className="text-link">Give it a try<Icon name="arrow" size={18} /></Link></div>}
      </div></div>
    </section>
    {!savedOnly && !embedded && <section className="sell-banner"><div className="sell-banner-icon"><Icon name="sofa" size={38} /></div><div><span className="eyebrow">MOVING OUT? MAKING ROOM?</span><h2>Your old favorite.<br className="mobile-break" /> Someone’s new beginning.</h2><p>List your furniture and pass a little comfort on.</p></div><Link href="/sell" className="button primary">List an item<Icon name="plus" size={18} /></Link></section>}
  </div>;
  return embedded ? content : <Shell>{content}</Shell>;
}
