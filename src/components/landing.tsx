"use client";
import Link from "next/link";
import { browseListings, categories, defaultFilters } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { FurnitureGrid, Icon, PendingView, Shell } from "./ui";

/**
 * The signed-out landing. It leads with search and the categories, not marketing sections, and uses no
 * illustrative images. Signed-out students can't read listings on the live site (the rules allow students only),
 * so real listings appear here only in preview, where the sample listings are on the device.
 */
const shelves = categories.filter(category => category !== "All furniture");

export function Landing() {
  const { demo, listings, restartPreviewOnboarding } = useMarketplace();
  const newest = demo ? browseListings(listings, { ...defaultFilters, sort: "newest" }, { saved: [], blocked: [], soldExamples: new Set() }).slice(0, 8) : [];
  return <Shell>
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-hero-copy">
          <h1>Used furniture from UC&nbsp;Davis students.</h1>
          <p>Desks, beds, sofas and lamps from people moving in and out. You pick it up around Davis.</p>
          <form className="landing-search" action="/browse" role="search">
            <label className="search-box"><Icon name="search" size={20} /><span className="sr-only">Search furniture</span><input type="search" name="q" placeholder="Try “desk” or “twin bed”" /></label>
            <button type="submit" className="button primary">Search</button>
          </form>
          <nav className="landing-shelves" aria-label="Categories">
            {shelves.map(category => <Link key={category} href={`/browse?q=${encodeURIComponent(category.split(" ")[0].toLowerCase())}`}>{category}</Link>)}
            <Link href="/browse">Everything</Link>
          </nav>
          <div className="landing-cta">
            {/* In preview, starting onboarding from here is a fresh visitor: new preference id, new Compare pairs. */}
            <Link href="/welcome" className="button" onClick={() => { if (demo) restartPreviewOnboarding(); }}>Get started</Link>
            <Link href="/login" className="text-link">Sign in</Link>
            <span className="landing-cta-note">UC Davis Google account needed.</span>
          </div>
          {demo && <Link href="/browse" className="text-link landing-skip">Skip to the preview<Icon name="arrow" size={16} /></Link>}
        </div>
      </section>

      {newest.length > 0 && <section className="landing-newest" aria-labelledby="landing-newest-title">
        <div className="landing-section-head"><h2 id="landing-newest-title" className="landing-section-title">Just listed</h2><Link href="/browse" className="text-link">See all<Icon name="arrow" size={16} /></Link></div>
        <FurnitureGrid listings={newest} />
      </section>}

      <section className="landing-steps" aria-labelledby="landing-how">
        <h2 id="landing-how" className="landing-section-title">How it works</h2>
        <ol className="landing-how-list">
          <li><strong>Sign in with your UC Davis Google account.</strong> Only students can see listings or message sellers.</li>
          <li><strong>Find something and message the seller.</strong> Or compare a few pieces in Discover if you&rsquo;re not sure what you want.</li>
          <li><strong>Meet at a public spot and pick it up.</strong> No shipping. Report or block anyone who makes you uneasy.</li>
        </ol>
      </section>

      <section className="landing-sell" aria-labelledby="landing-sell-title">
        <h2 id="landing-sell-title" className="landing-section-title">Moving out?</h2>
        <p>Take a few photos, set a price, and you&rsquo;re listed. <Link href="/welcome" className="text-link">List an item<Icon name="arrow" size={16} /></Link></p>
      </section>
    </div>
    <PendingView />
  </Shell>;
}
