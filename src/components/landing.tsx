"use client";
import Link from "next/link";
import { useMarketplace } from "./marketplace-provider";
import { FurniturePhoto, PendingView, PriceTag, Shell, TilePhoto } from "./ui";
import { cleanedPhoto } from "@/lib/photos";
import type { Listing } from "@/lib/domain";

const facts = [
  { title: "UC Davis Google only", copy: "Every account signs in with a @ucdavis.edu Google account." },
  { title: "Pickup around Davis", copy: "No shipping, no couriers. You see the piece before you pay." },
  { title: "Real photos", copy: "Backgrounds are cleaned for browsing. The seller’s own photos stay on every listing." },
];

const steps = [
  { title: "Sign in with UC Davis Google", copy: "No new password. Tell us what you need and your budget, or skip it." },
  { title: "Message the seller", copy: "Ask about size or wear and agree on a time. Your exact address stays private." },
  { title: "Pick it up", copy: "Meet somewhere public, check the piece, then pay. Both of you confirm it’s done." },
];

/** The sell panel's before/after: a real sample photo and the cleaned copy made from it. */
const SELL_EXAMPLE = "/images/listings/pixabay-1336497.jpg";

/** Newest available pieces, cleaned photos first so the landing shows the ivory tiles. */
function newest(listings: Listing[], count: number) {
  const available = listings.filter(item => item.status === "available" && !item.hidden).sort((a, b) => b.createdAt - a.createdAt);
  const cleaned = available.filter(item => cleanedPhoto(item.imageUrls[0]));
  return [...cleaned, ...available.filter(item => !cleaned.includes(item))].slice(0, count);
}

function Tile({ listing }: { listing: Listing }) {
  const body = <><div className="card-image"><TilePhoto listing={listing} sizes="(max-width: 767px) 45vw, 22vw" /><PriceTag price={listing.price} className="card-price" /></div>
    <div className="card-copy"><h3>{listing.title}</h3><p className="card-meta">{listing.condition} · {listing.area}</p></div></>;
  return <li className="listing-card"><Link href={`/listings/${listing.id}`} className="tile-link">{body}</Link></li>;
}

export function Landing() {
  const { demo, listings, restartPreviewOnboarding } = useMarketplace();
  // Only the preview shows sample pieces. Signed-out visitors on the live site can't read listings, so the live
  // landing has no listing row at all rather than made-up ones.
  const shown = demo ? newest(listings, 4) : [];
  const sellClean = cleanedPhoto(SELL_EXAMPLE);
  return <Shell>
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-hero-copy">
          <h1>Furniture from UC Davis students who are moving out.</h1>
          <p>Find a desk, a bed frame or a lamp near campus. Message the seller and pick it up yourself.</p>
          <div className="landing-cta">
            {/* In preview, starting onboarding from here is a fresh visitor: new preference id, new Compare pairs. */}
            <Link href="/welcome" className="button primary" onClick={() => { if (demo) restartPreviewOnboarding(); }}>Get started</Link>
            {demo ? <Link href="/browse" className="text-link">Browse without signing in</Link> : <Link href="/login" className="text-link">I already have an account</Link>}
          </div>
        </div>
        <dl className="landing-facts">
          {facts.map(fact => <div key={fact.title}><dt>{fact.title}</dt><dd>{fact.copy}</dd></div>)}
        </dl>
      </section>

      {shown.length > 0 && <section className="landing-listed" aria-labelledby="landing-listed-title">
        <div className="section-head"><h2 id="landing-listed-title">Just listed</h2><Link className="text-link" href="/browse">See all {listings.filter(item => item.status === "available").length}</Link></div>
        <ul className="furniture-grid landing-grid">{shown.map(listing => <Tile key={listing.id} listing={listing} />)}</ul>
        <p className="field-help">Sample pieces in this preview.</p>
      </section>}

      <section className="landing-steps" id="how-it-works" aria-labelledby="landing-how">
        <h2 id="landing-how">How it works</h2>
        <ol className="landing-step-list">
          {steps.map((step, index) => <li key={step.title} className="landing-step">
            <span className="step-number">{index + 1}</span>
            <h3>{step.title}</h3><p>{step.copy}</p>
          </li>)}
        </ol>
      </section>

      <section className="landing-sell" aria-labelledby="landing-sell-title">
        <div className="landing-sell-copy">
          <h2 id="landing-sell-title">Moving out? List it in a couple of minutes.</h2>
          <p>Take a photo where it stands. We clean up the background so it looks like the other listings, and keep your original photo on the listing too.</p>
          <Link href={demo ? "/sell" : "/welcome"} className="button primary">Sell an item</Link>
        </div>
        {sellClean && <div className="landing-sell-photos" aria-hidden="true">
          <figure className="is-original"><FurniturePhoto src={SELL_EXAMPLE} title="" sizes="(max-width: 767px) 60vw, 28vw" /><figcaption>Your photo</figcaption></figure>
          <figure className="is-cleaned"><FurniturePhoto src={sellClean} title="" sizes="(max-width: 767px) 40vw, 18vw" /><figcaption>How it shows in Browse</figcaption></figure>
        </div>}
      </section>
    </div>
    <PendingView />
  </Shell>;
}
