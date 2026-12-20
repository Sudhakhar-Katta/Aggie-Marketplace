"use client";
import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";
import { LogoMark } from "./ui";

/** Cleaned sample photos, all on the same ivory, so side by side they read as one showroom floor. */
const floor = [
  { src: "/images/listings/clean/pixabay-10517293.jpg", alt: "A leather armchair", price: "$60" },
  { src: "/images/listings/clean/pixabay-9053405.jpg", alt: "A round side table", price: "$15" },
  { src: "/images/listings/clean/pixabay-1336497.jpg", alt: "A low sideboard", price: "$45" },
  { src: "/images/listings/clean/pixabay-730681.jpg", alt: "A wooden desk with a desk chair", price: "$70" },
  { src: "/images/listings/clean/pixabay-1872196.jpg", alt: "A small loveseat", price: "$85" },
];

const faqs = [
  { q: "Who can join?", a: "UC Davis students. Everyone signs in with their @ucdavis.edu Google account, so you're always dealing with another student." },
  { q: "What can I buy and sell?", a: "Furniture only: desks, chairs, bed frames, dressers, shelves, sofas and tables." },
  { q: "Do you ship?", a: "No. You meet the other student around Davis, see the piece in person, then pay." },
  { q: "Can I list something before January 11?", a: "Not yet. Listing opens on January 11, the same day as buying. Leave your email and we'll tell you when." },
  { q: "Is this run by UC Davis?", a: "No. It's built for UC Davis students, but it isn't run by the university." },
];

/** "Tell me when it opens." Draft only: nothing is saved yet. */
function NotifyForm({ compact = false }: { compact?: boolean }) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <p className="soon-sent" role="status">Got it. We’ll email you once, on January 11.</p>;
  return <form className={`soon-form${compact ? " is-compact" : ""}`} onSubmit={event => { event.preventDefault(); setSent(true); }}>
    <label htmlFor={id} className="sr-only">Your email</label>
    <div className="soon-form-row">
      <input id={id} type="email" required autoComplete="email" placeholder="you@ucdavis.edu" value={email} onChange={event => setEmail(event.target.value)} />
      <button type="submit" className="button primary">Notify me</button>
    </div>
  </form>;
}

export function ComingSoon() {
  return <>
    <header className="site-header"><div className="header-inner">
      <span className="brand"><LogoMark /><span>Aggie Marketplace</span></span>
      <span className="soon-when">Opens <span className="wide-date">Monday, January 11</span><span className="short-date">Jan 11</span></span>
    </div></header>
    <main id="main-content" tabIndex={-1} className="soon">
      <section className="soon-hero">
        <h1>Furniture from students moving out.<span>Opens January 11.</span></h1>
        <p>Enter your email and we’ll tell you the day it opens.</p>
        <NotifyForm />
        <p className="soon-facts">UC Davis students only · Pickup around Davis · Furniture only</p>
      </section>

      <ul className="soon-floor" aria-label="The kind of furniture you’ll find">
        {floor.map(item => <li key={item.src}>
          <Image src={item.src} alt={item.alt} width={800} height={1000} sizes="(max-width: 767px) 50vw, 20vw" priority />
          <span className="price-tag">{item.price}</span>
        </li>)}
      </ul>

      <section className="soon-steps" aria-labelledby="soon-how">
        <h2 id="soon-how">How it works</h2>
        <ol>
          <li>
            <div className="soon-step-copy"><span className="soon-step-number">1</span><h3>Sign in with your UC Davis account</h3><p>No new password. Only students can join, so you always know who you’re meeting.</p></div>
            <div className="soon-snippet soon-snippet-signin" aria-hidden="true">
              <span className="soon-snippet-label">Sign in</span>
              <span className="soon-fake-button">Continue with UC Davis Google</span>
              <span className="soon-snippet-note">Only @ucdavis.edu accounts</span>
            </div>
          </li>
          <li>
            <div className="soon-step-copy"><span className="soon-step-number">2</span><h3>Message the seller</h3><p>Ask about size or wear and pick a time. Your exact address stays private.</p></div>
            <div className="soon-snippet soon-snippet-chat" aria-hidden="true">
              <span className="soon-snippet-label">Wooden desk · $70</span>
              <p className="is-them">hi! is the desk still available? could i grab it saturday?</p>
              <p className="is-me">yes! saturday after 2 works. meet by the MU?</p>
            </div>
          </li>
          <li>
            <div className="soon-step-copy"><span className="soon-step-number">3</span><h3>Pick it up</h3><p>Meet somewhere public, check the piece, then pay. Both of you confirm it’s done.</p></div>
            <div className="soon-snippet soon-snippet-done" aria-hidden="true">
              <span className="soon-snippet-label">Picked up Saturday</span>
              <dl><div><dt>Buyer</dt><dd>Confirmed</dd></div><div><dt>Seller</dt><dd>Confirmed</dd></div></dl>
            </div>
          </li>
        </ol>
      </section>

      <section className="soon-faq" aria-labelledby="soon-faq">
        <h2 id="soon-faq">Questions</h2>
        <div>
          {faqs.map(item => <details key={item.q}><summary>{item.q}</summary><p>{item.a}</p></details>)}
        </div>
      </section>

      <section className="soon-closing" aria-labelledby="soon-closing">
        <h2 id="soon-closing">Moving out, or moving in? See you January 11.</h2>
        <NotifyForm compact />
      </section>
    </main>
    <footer className="site-footer"><span>Aggie Marketplace · For UC Davis students. Not run by UC Davis.</span><nav className="footer-links" aria-label="Site information"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav></footer>
  </>;
}
