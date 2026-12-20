"use client";
import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";
import { LogoMark } from "./ui";

/**
 * The pre-launch page, "big date" direction (Satya, 2026-12-20): a giant JAN 11 in ink with one real piece of
 * furniture sitting on it. The cleaned photos share the page's ivory, so they sit straight on the page with no tile.
 */
const pieces = [
  { src: "/images/listings/clean/pixabay-730681.jpg", alt: "A wooden desk with a desk chair", price: "$70", name: "Desk and chair" },
  { src: "/images/listings/clean/pixabay-1336497.jpg", alt: "A low sideboard", price: "$45", name: "Sideboard" },
  { src: "/images/listings/clean/pixabay-9053405.jpg", alt: "A round side table", price: "$15", name: "Side table" },
  { src: "/images/listings/clean/pixabay-1872196.jpg", alt: "A small loveseat", price: "$85", name: "Loveseat" },
];

const rules = [
  { title: "UC Davis students only.", copy: "Everyone signs in with their @ucdavis.edu Google account." },
  { title: "Pickup around Davis.", copy: "No shipping. Meet somewhere public, check the piece, then pay." },
  { title: "Furniture only.", copy: "Desks, chairs, bed frames, dressers, shelves and sofas." },
];

/** "Tell me when it opens." Draft only: nothing is saved yet. */
function NotifyForm() {
  const id = useId();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <p className="soon-sent" role="status">Got it. We’ll email you once, on January 11.</p>;
  return <form className="soon-form" onSubmit={event => { event.preventDefault(); setSent(true); }}>
    <label htmlFor={id} className="sr-only">Your email</label>
    <input id={id} type="email" required autoComplete="email" placeholder="you@ucdavis.edu" value={email} onChange={event => setEmail(event.target.value)} />
    <button type="submit" className="button primary">Notify me</button>
  </form>;
}

export function ComingSoon() {
  return <div className="soon">
    <header className="soon-top">
      <span className="brand"><LogoMark /><span>Aggie Marketplace</span></span>
      <span className="soon-when">Winter quarter</span>
    </header>
    <main id="main-content" tabIndex={-1}>
      <section className="soon-hero" aria-labelledby="soon-title">
        <h1 id="soon-title" className="soon-lede">Furniture from Aggies moving out.</h1>
        <figure className="soon-chair">
          <Image src="/images/listings/clean/pixabay-10517293.jpg" alt="A leather armchair with a plaid throw" width={800} height={1000} sizes="(max-width: 767px) 80vw, 40vw" priority />
          <span className="price-tag">$60</span>
        </figure>
        <p className="soon-date" aria-label="Opens January 11">JAN 11</p>
        <div className="soon-under">
          <p>Buy and sell with UC Davis students. Pick it up around Davis.</p>
          <NotifyForm />
        </div>
      </section>

      <section className="soon-rules" aria-label="How it works">
        {rules.map(rule => <div key={rule.title}><h2>{rule.title}</h2><p>{rule.copy}</p></div>)}
      </section>

      <section className="soon-pieces" aria-labelledby="soon-pieces-title">
        <h2 id="soon-pieces-title">The kind of thing you’ll find.</h2>
        <ul>
          {pieces.map(piece => <li key={piece.src}>
            <div className="soon-piece-photo"><Image src={piece.src} alt={piece.alt} width={800} height={1000} sizes="(max-width: 767px) 50vw, 25vw" /><span className="price-tag">{piece.price}</span></div>
            <p>{piece.name}</p>
          </li>)}
        </ul>
        <p className="soon-note">Sample pieces. Real listings go up on January 11.</p>
      </section>

      <section className="soon-closing" aria-labelledby="soon-closing-title">
        <h2 id="soon-closing-title">See you Monday, <span>January 11.</span></h2>
        <NotifyForm />
      </section>
    </main>
    <footer className="soon-foot"><span>Aggie Marketplace · For UC Davis students. Not run by UC Davis.</span><nav aria-label="Site information"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav></footer>
  </div>;
}
