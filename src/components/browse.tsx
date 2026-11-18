"use client";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { categories, conditions, defaultFilters, filterListings, meetupSpots, type Filters } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, EmptyState, Icon, FurnitureGrid, Shell } from "./ui";

function FilterControls({ filters, update, reset }: { filters: Filters; update: (value: Partial<Filters>) => void; reset: () => void }) {
  return <div className="filter-controls">
    <div className="filter-heading"><h2>Filters</h2><button className="text-button" onClick={reset}>Reset all</button></div>
    <fieldset><legend>Category</legend>{categories.map(category => <label className="radio-row" key={category}><input type="radio" name="category" checked={filters.category === category} onChange={() => update({ category })} /><span>{category}</span></label>)}</fieldset>
    <fieldset><legend>Price range</legend><label htmlFor="max-price" className="field-label">Maximum price</label><div className="price-input"><span>$</span><input id="max-price" type="number" min="0" max="10000" placeholder="Any price" value={filters.maxPrice ?? ""} onChange={event => update({ maxPrice: event.target.value === "" ? null : Number(event.target.value) })} /></div><p className="field-help">A good find for every budget.</p></fieldset>
    <fieldset><legend>Condition</legend><select aria-label="Filter by condition" value={filters.condition} onChange={event => update({ condition: event.target.value })}><option value="">Any condition</option>{conditions.map(condition => <option key={condition}>{condition}</option>)}</select></fieldset>
    <fieldset><legend>Meetup spot</legend><select aria-label="Filter by meetup spot" value={filters.area} onChange={event => update({ area: event.target.value })}><option value="">Any meetup spot</option>{meetupSpots.map(spot => <option key={spot}>{spot}</option>)}</select></fieldset>
    <div className="sidebar-note"><Icon name="leaf" size={23} /><h3>A little less new.<br />A little more you.</h3><p>Give good furniture another chapter.</p></div>
  </div>;
}

export function BrowsePage({ savedOnly = false, embedded = false }: { savedOnly?: boolean; embedded?: boolean }) {
  const { listings, saved, blocked } = useMarketplace();
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [showFilters, setShowFilters] = useState(false);
  const update = (value: Partial<Filters>) => setFilters(current => ({ ...current, ...value }));
  const reset = () => setFilters(defaultFilters);
  const visible = filterListings(listings.filter(item => !blocked.includes(item.ownerId) && (!savedOnly || saved.includes(item.id))), filters, saved);
  const activeFilters = Number(filters.category !== "All furniture") + Number(filters.maxPrice !== null) + Number(Boolean(filters.condition)) + Number(Boolean(filters.area));
  const content = <div className={embedded ? "browse-embedded" : "page-container"}>
    {!savedOnly && !embedded ? <>
      <section className="hero"><div className="hero-copy"><span className="eyebrow"><span className="tiny-dot" />FOR AGGIES, BY AGGIES</span><h1>Make yourself<br />at home.</h1><p>Good furniture deserves a second home.<br className="desktop-break" /> Find yours, right here in Davis.</p><a href="#furniture" className="hero-link">Find your next favorite <Icon name="arrow" size={18} /></a></div><div className="hero-image"><Image src="/images/hero.png" alt="Illustrative student apartment with comfortable secondhand furniture" fill sizes="(max-width: 767px) 45vw, 50vw" priority /><div className="hero-caption"><Icon name="leaf" size={17} />More character. Less cost.</div></div></section>
      <div className="community-strip"><span><Icon name="shield" size={18} />UC Davis students only</span><span><Icon name="pin" size={18} />Find it close to campus</span><span><Icon name="leaf" size={18} />Good for your space. Better for the planet.</span></div>
    </> : savedOnly ? <header className="page-heading"><span className="eyebrow">YOUR SHORTLIST</span><h1>Good finds, kept close.</h1><p>Your saved furniture, all in one place. Ready when you are.</p></header> : null}
    <section id="furniture" className="browse-section" aria-label={savedOnly ? "Saved furniture" : "Browse furniture"}>
      <div className="browse-heading"><div><span className="eyebrow">{savedOnly ? "SAVED FOR LATER" : "SECONDHAND. FIRST CHOICE."}</span><h2>{savedOnly ? "Your saved finds" : "Find your kind of furniture"}</h2></div><span className="location-label"><Icon name="pin" size={16} />Davis, CA</span></div>
      <div className="search-row"><label className="search-box"><Icon name="search" size={20} /><span className="sr-only">Search furniture</span><input placeholder="A desk, a cozy chair, a fresh start…" type="search" value={filters.search} onChange={event => update({ search: event.target.value })} />{filters.search && <button aria-label="Clear search" onClick={() => update({ search: "" })}><Icon name="close" size={18} /></button>}</label><button className={`button filter-toggle ${showFilters ? "active" : ""}`} aria-expanded={showFilters} aria-controls="marketplace-filters" onClick={() => setShowFilters(current => !current)}><Icon name="filter" size={18} />Filters{activeFilters > 0 && <span className="count">{activeFilters}</span>}</button></div>
      <div className="budget-row"><span>Shop your budget</span>{[{ label: "All prices", value: null }, { label: "Free", value: 0 }, { label: "Under $25", value: 25 }, { label: "Under $50", value: 50 }].map(budget => <button key={budget.label} className={`chip ${filters.maxPrice === budget.value ? "selected" : ""}`} aria-pressed={filters.maxPrice === budget.value} onClick={() => update({ maxPrice: budget.value })}>{budget.label === "Free" && <Icon name="leaf" size={14} />}{budget.label}</button>)}</div>
      <div className="market-layout"><aside id="marketplace-filters" className={`filters-sidebar ${showFilters ? "is-open" : ""}`} aria-label="Furniture filters"><FilterControls filters={filters} update={update} reset={reset} /></aside><div className="market-results"><div className="results-toolbar"><p><strong>{visible.length}</strong> {savedOnly ? "saved finds" : "good finds"}<span className="results-extra"> near you</span></p><label className="sort-label">Sort by<select value={filters.sort} onChange={event => update({ sort: event.target.value as Filters["sort"] })}><option value="recommended">Recommended</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="newest">Newest first</option></select></label></div>
        <AccessGate>{visible.length ? <FurnitureGrid listings={visible} /> : <EmptyState icon={savedOnly ? "heart" : "search"} title={savedOnly && saved.length === 0 ? "Your next favorite is out there." : "No furniture matches just yet."} action={savedOnly && saved.length === 0 ? <Link href="/" className="button primary">Explore furniture<Icon name="arrow" size={18} /></Link> : <button onClick={reset} className="button primary">Clear filters</button>}>{savedOnly && saved.length === 0 ? "Tap the heart on any listing to keep it here for later." : "Try a different search or loosen a filter to see more finds."}</EmptyState>}</AccessGate>
        {!savedOnly && <div className="discover-prompt"><span className="discover-prompt-icon"><Icon name="sparkles" size={23} /></span><div><h3>A good match is a swipe away.</h3><p>Meet furniture you might love in Discover.</p></div><Link href="/discover" className="text-link">Give it a try<Icon name="arrow" size={18} /></Link></div>}
      </div></div>
    </section>
    {!savedOnly && !embedded && <section className="sell-banner"><div className="sell-banner-icon"><Icon name="sofa" size={38} /></div><div><span className="eyebrow">MOVING OUT? MAKING ROOM?</span><h2>Your old favorite.<br className="mobile-break" /> Someone’s new beginning.</h2><p>List your furniture and pass a little comfort on.</p></div><Link href="/sell" className="button primary">List an item<Icon name="plus" size={18} /></Link></section>}
  </div>;
  return embedded ? content : <Shell>{content}</Shell>;
}
