"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useMarketplace } from "./marketplace-provider";
import { Icon, PendingView, PriceTag, Shell, TilePhoto } from "./ui";
import { cleanedPhoto } from "@/lib/photos";
import type { Listing } from "@/lib/domain";
import { launchBigDate, launchConfig } from "@/lib/launch";
import { Countdown, useLaunch } from "./launch";
import { isUcDavisEmail, normalizeEmail, PREVIEW_SIGNUP_KEY, signupMessages } from "@/lib/launch-signup";

/** Browse with one category picked (the `category` URL param takes the exact names from `categories`). */
const categoryHref = (category: string) => `/browse?${new URLSearchParams({ category })}`;

/** "Shop by room": each category with a line drawing in the cowch's style (public/images/drawings), never a photo. */
const rooms = [
  { category: "Seating", drawing: "sofa" },
  { category: "Desks & tables", drawing: "desk" },
  { category: "Beds", drawing: "bed" },
  { category: "Storage", drawing: "dresser" },
  { category: "Lighting", drawing: "lamp" },
];

const facts = [
  { lead: "Only", rest: "UC Davis", copy: "Everyone signs in with a UC Davis Google account, so you always know you're meeting a student." },
  { lead: "Only", rest: "furniture", copy: "Couches, desks, beds, dressers and lamps. Nothing else to scroll past." },
  { lead: "Pick up", rest: "in Davis", copy: "No shipping. Agree on a time in the chat, see the piece, then pay the seller in person." },
];

const steps = [
  { title: "Sign in with UC Davis Google", copy: "No new password. Tell us what you need and your budget, or skip it." },
  { title: "Message the seller", copy: "Ask about size or wear and agree on a time. Your exact address stays private." },
  { title: "Pick it up", copy: "Meet somewhere public, check the piece, then pay. Both of you confirm it’s done." },
];

/** Before launch (early sellers mode): how listing early works. */
const earlySteps = (day: string) => [
  { title: "Make your account now", copy: "Sign in with UC Davis Google. No new password, and you're ready the moment it opens." },
  { title: "Invited? List early", copy: "Early selling is by invite only. Open your invite link, add a photo and a price, and it's up." },
  { title: `Everyone's in ${day}`, copy: "Browse, message sellers and pick up around Davis. Selling opens to everyone too." },
];

const earlyTiles = [{ drawing: "desk", price: 35 }, { drawing: "dresser", price: 0 }, { drawing: "chair", price: 15 }];

/** The sell panel: three drawn pieces with price tags, so the live page has no stock photos. */
const sellTiles = [{ drawing: "armchair", price: 40 }, { drawing: "shelf", price: 0 }, { drawing: "table", price: 25 }];

/** Newest available pieces, cleaned photos first. */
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
  const { closed } = useLaunch();
  return closed ? <EarlyLanding /> : <OpenLanding />;
}

/** The landing page before launch: the big date and the countdown. Early selling is by invite only. */
function EarlyLanding() {
  const { demo, restartPreviewOnboarding } = useMarketplace();
  const { day, short } = useLaunch();
  const bigDate = launchBigDate(launchConfig);
  return <Shell>
    <div className="landing is-early">
      <section className="landing-hero">
        <div className="landing-wrap">
          <div className="landing-hero-copy">
            <p className="early-kicker">Coming soon</p>
            <h1>Furniture from <em>other</em> Aggies.</h1>
            <p>Aggie Marketplace opens to every UC Davis student on {day}. Buy and sell desks, beds and couches, and pick them up around Davis.</p>
            <div className="landing-cta">
              <Link href={demo ? "/welcome" : "/login"} className="button primary has-arrow" onClick={() => { if (demo) restartPreviewOnboarding(); }}>Make your account</Link>
              <Link href="/invite" className="text-link">I have an invite</Link>
            </div>
            <LaunchSignup day={day} />
          </div>
          <div className="landing-date">
            {/* eslint-disable-next-line @next/next/no-img-element -- a small static SVG drawing */}
            <img src="/images/drawings/armchair.svg" alt="" width={260} height={260} />
            {bigDate && <p aria-hidden="true"><span>Opens</span>{bigDate}</p>}
            <Countdown className="landing-countdown" />
          </div>
        </div>
      </section>

      <section className="landing-facts" aria-label="What makes it different">
        <dl className="landing-wrap">
          {facts.map(fact => <div key={fact.rest}><dt>{fact.lead} {fact.rest}</dt><dd>{fact.copy}</dd></div>)}
        </dl>
      </section>

      <div className="landing-wrap">
        <section className="landing-section" id="how-it-works" aria-labelledby="landing-how">
          <div className="section-head"><h2 id="landing-how">Before it opens</h2></div>
          <ol className="landing-step-list">
            {earlySteps(short).map((step, index) => <li key={step.title} className="landing-step">
              <span className="step-number">{index + 1}</span>
              <h3>{step.title}</h3><p>{step.copy}</p>
            </li>)}
          </ol>
        </section>

        <section className="landing-sell" aria-labelledby="landing-sell-title">
          <div className="landing-sell-copy">
            <h2 id="landing-sell-title">Got an invite to sell early?</h2>
            <p>Pieces listed before {day} are waiting on day one, when the most students are looking. Open the link you were sent, or enter your code.</p>
            <Link href="/invite" className="button primary">Use my invite</Link>
          </div>
          <ul className="landing-sell-tiles" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG drawings */}
            {earlyTiles.map(tile => <li key={tile.drawing}><img src={`/images/drawings/${tile.drawing}.svg`} alt="" width={200} height={250} /><PriceTag price={tile.price} /></li>)}
          </ul>
        </section>
      </div>
    </div>
    <PendingView />
  </Shell>;
}

/** "Email me when it opens": a UC Davis email, saved by /api/launch-signup. The preview keeps it in the browser. */
function LaunchSignup({ day }: { day: string }) {
  const { demo } = useMarketplace();
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (demo && localStorage.getItem(PREVIEW_SIGNUP_KEY)) { setStatus("saved"); setMessage(signupMessages.saved); }
  }, [demo]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = normalizeEmail(email);
    if (!isUcDavisEmail(clean)) { setStatus("error"); setMessage(signupMessages.invalid); return; }
    setStatus("saving");
    if (demo) { localStorage.setItem(PREVIEW_SIGNUP_KEY, clean); setStatus("saved"); setMessage(signupMessages.saved); return; }
    try {
      const response = await fetch("/api/launch-signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: clean, website }) });
      const body = await response.json().catch(() => null) as { result?: string; message?: string } | null;
      if (response.ok && body?.result === "saved") { setStatus("saved"); setMessage(signupMessages.saved); return; }
      setStatus("error"); setMessage(body?.message ?? signupMessages.unavailable);
    } catch { setStatus("error"); setMessage(signupMessages.unavailable); }
  }

  if (status === "saved") return <p className="launch-signup-done" role="status"><Icon name="check" size={18} /> {message}</p>;
  return <form className="launch-signup" onSubmit={submit} noValidate>
    <label htmlFor="launch-email">Get an email when it opens on {day}</label>
    <div className="landing-search launch-signup-box">
      <input id="launch-email" name="email" type="email" inputMode="email" autoComplete="email" placeholder="aggie@ucdavis.edu"
        value={email} onChange={event => { setEmail(event.target.value); if (status === "error") setStatus("idle"); }}
        aria-invalid={status === "error"} aria-describedby={status === "error" ? "launch-email-error" : "launch-email-note"} maxLength={254} required />
      <button type="submit" className="button primary" disabled={status === "saving"}>{status === "saving" ? "Saving…" : "Notify me"}</button>
    </div>
    {/* Hidden from people; bots that fill every field are ignored. */}
    <input className="launch-signup-trap" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={website} onChange={event => setWebsite(event.target.value)} />
    {status === "error"
      ? <p id="launch-email-error" className="inline-error" role="alert">{message}</p>
      : <p id="launch-email-note" className="launch-signup-note">UC Davis emails only. One email at launch, nothing else. <Link href="/privacy" className="text-link">Privacy</Link></p>}
  </form>;
}

function OpenLanding() {
  const { demo, listings, restartPreviewOnboarding } = useMarketplace();
  // Only the preview shows sample pieces. Signed-out visitors on the live site can't read listings, so the live
  // landing has no listing row at all rather than made-up ones.
  const shown = demo ? newest(listings, 8) : [];
  return <Shell>
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-wrap">
          <div className="landing-hero-copy">
            <h1>Furniture from <em>other</em> Aggies.</h1>
            <p>Desks, bed frames and couches from UC Davis students who are moving out. Message the seller and pick it up near campus.</p>
            {/* A plain GET form: `/browse?q=` is how Browse already takes a search. */}
            <form className="landing-search" action="/browse" role="search">
              <Icon name="search" size={20} />
              <label className="sr-only" htmlFor="landing-q">Search furniture</label>
              <input id="landing-q" name="q" type="search" placeholder="Search couches, desks, beds, lamps" />
              <button type="submit" className="button primary">Search</button>
            </form>
            <nav className="landing-quick" aria-label="Categories">
              {rooms.map(room => <Link key={room.category} href={categoryHref(room.category)}>{room.category}</Link>)}
            </nav>
            <div className="landing-cta">
              {/* In preview, starting onboarding from here is a fresh visitor: new preference id, new Compare pairs. */}
              {/* Live: one screen signs in and makes accounts (it's the same Google button). */}
              <Link href={demo ? "/welcome" : "/login"} className="button primary has-arrow" onClick={() => { if (demo) restartPreviewOnboarding(); }}>Get started</Link>
              {demo && <Link href="/browse" className="text-link">Browse without signing in</Link>}
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small static SVG */}
          <div className="landing-cow" aria-hidden="true"><img src="/brand/cowch.svg" alt="" width={152} height={180} /></div>
        </div>
      </section>

      <div className="landing-wrap">
        {shown.length > 0 && <section className="landing-section" aria-labelledby="landing-listed-title">
          <div className="section-head"><h2 id="landing-listed-title">Fresh this week</h2><Link className="text-link" href="/browse">See all {listings.filter(item => item.status === "available").length}</Link></div>
          <ul className="landing-strip">{shown.map(listing => <Tile key={listing.id} listing={listing} />)}</ul>
          <p className="field-help">Sample pieces in this preview.</p>
        </section>}

        <section className="landing-section" aria-labelledby="landing-rooms-title">
          <div className="section-head"><h2 id="landing-rooms-title">Shop by room</h2><Link className="text-link" href="/browse">All furniture</Link></div>
          <ul className="landing-rooms">
            {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG drawings */}
            {rooms.map(room => <li key={room.category} className="landing-room"><Link href={categoryHref(room.category)}><img src={`/images/drawings/${room.drawing}.svg`} alt="" width={200} height={200} /><span>{room.category}<Icon name="chevron" size={18} /></span></Link></li>)}
          </ul>
        </section>
      </div>

      <section className="landing-facts" aria-label="What makes it different">
        <dl className="landing-wrap">
          {facts.map(fact => <div key={fact.rest}><dt>{fact.lead} {fact.rest}</dt><dd>{fact.copy}</dd></div>)}
        </dl>
      </section>

      <div className="landing-wrap">
        <section className="landing-section" id="how-it-works" aria-labelledby="landing-how">
          <div className="section-head"><h2 id="landing-how">How it works</h2></div>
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
            <p>Take a photo where it stands, add a price and the part of town. Other students message you in the app.</p>
            <Link href={demo ? "/sell" : "/welcome"} className="button primary">Sell an item</Link>
          </div>
          <ul className="landing-sell-tiles" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG drawings */}
            {sellTiles.map(tile => <li key={tile.drawing}><img src={`/images/drawings/${tile.drawing}.svg`} alt="" width={200} height={250} /><PriceTag price={tile.price} /></li>)}
          </ul>
        </section>
      </div>
    </div>
    <PendingView />
  </Shell>;
}
