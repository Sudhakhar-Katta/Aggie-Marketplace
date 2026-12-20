"use client";
import Link from "next/link";
import { useState } from "react";
import { FurniturePhoto, LogoMark } from "./ui";
import { cleanedPhoto } from "@/lib/photos";

// The same facts, steps and sell example as the landing page, so the pre-launch page reads as the site itself.
const facts = [
  { title: "UC Davis Google only", copy: "Every account signs in with a @ucdavis.edu Google account." },
  { title: "Pickup around Davis", copy: "No shipping, no couriers. You see the piece before you pay." },
  { title: "Furniture only", copy: "Desks, bed frames, chairs, dressers and shelves from students moving out." },
];

const steps = [
  { title: "Sign in with UC Davis Google", copy: "No new password. Tell us what you need and your budget, or skip it." },
  { title: "Message the seller", copy: "Ask about size or wear and agree on a time. Your exact address stays private." },
  { title: "Pick it up", copy: "Meet somewhere public, check the piece, then pay. Both of you confirm it’s done." },
];

const SELL_EXAMPLE = "/images/listings/pixabay-1336497.jpg";

/** "Get one email when it opens." Draft only: nothing is saved yet. */
function NotifyForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <p className="soon-sent" role="status">Got it. We’ll email you once, on January 11.</p>;
  return <form className="soon-form" onSubmit={event => { event.preventDefault(); setSent(true); }}>
    <label htmlFor="soon-email">Get one email when it opens</label>
    <div className="soon-form-row">
      <input id="soon-email" type="email" required autoComplete="email" placeholder="you@ucdavis.edu" value={email} onChange={event => setEmail(event.target.value)} />
      <button type="submit" className="button primary">Notify me</button>
    </div>
  </form>;
}

export function ComingSoon() {
  const sellClean = cleanedPhoto(SELL_EXAMPLE);
  return <>
    <header className="site-header"><div className="header-inner">
      <span className="brand"><LogoMark /><span>Aggie Marketplace</span></span>
      <span className="soon-when">Opens <span className="wide-date">Monday, January 11</span><span className="short-date">Jan 11</span></span>
    </div></header>
    <main id="main-content" tabIndex={-1}>
      <div className="landing">
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <h1>Furniture from UC Davis students who are moving out. Opens January 11.</h1>
            <p>Find a desk, a bed frame or a chair near campus. Message the seller and pick it up yourself.</p>
            <NotifyForm />
          </div>
          <dl className="landing-facts">
            {facts.map(fact => <div key={fact.title}><dt>{fact.title}</dt><dd>{fact.copy}</dd></div>)}
          </dl>
        </section>

        <section className="landing-steps soon-steps" aria-labelledby="soon-how">
          <h2 id="soon-how">How it will work</h2>
          <ol className="landing-step-list">
            {steps.map((step, index) => <li key={step.title} className="landing-step">
              <span className="step-number">{index + 1}</span>
              <h3>{step.title}</h3><p>{step.copy}</p>
            </li>)}
          </ol>
        </section>

        <section className="landing-sell soon-sell" aria-labelledby="soon-sell">
          <div className="landing-sell-copy">
            <h2 id="soon-sell">Moving out? List it on January 11.</h2>
            <p>Take a photo where it stands. We clean up the background so it looks like the other listings, and keep your original photo on the listing too.</p>
            <a href="#soon-email" className="button primary">Get one email when it opens</a>
          </div>
          {sellClean && <div className="landing-sell-photos" aria-hidden="true">
            <figure className="is-original"><FurniturePhoto src={SELL_EXAMPLE} title="" sizes="(max-width: 767px) 60vw, 28vw" /><figcaption>Your photo</figcaption></figure>
            <span className="soon-arrow">→</span>
            <figure className="is-cleaned"><FurniturePhoto src={sellClean} title="" sizes="(max-width: 767px) 40vw, 18vw" /><figcaption>How it shows in Browse</figcaption></figure>
          </div>}
        </section>
      </div>
    </main>
    <footer className="site-footer"><span>Aggie Marketplace · For UC Davis students. Not run by UC Davis.</span><nav className="footer-links" aria-label="Site information"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav></footer>
  </>;
}
