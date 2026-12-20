"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { LogoMark } from "./ui";

/** The launch carousel's line drawings (instagram-flyer/v4-jan-11-lilac), with the prices the carousel used. */
const pieces = [
  { src: "chair", label: "A chair", price: "$15" },
  { src: "desk", label: "A desk", price: "$60" },
  { src: "dresser", label: "A dresser", price: "$70" },
  { src: "table", label: "A side table", price: "$25" },
  { src: "shelf", label: "A bookshelf", price: "$30" },
];

const facts = [
  { title: "UC Davis students only", copy: "Everyone signs in with their UC Davis Google account." },
  { title: "Furniture only", copy: "Desks, beds, chairs, dressers and shelves from students moving out." },
  { title: "Pickup around Davis", copy: "No shipping. You see the piece before you pay." },
];

/** "Tell me when it opens." Draft only: nothing is saved yet (see the review notes before going live). */
function NotifyForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <p className="soon-sent" role="status">Got it. We&apos;ll email you on January 11, once.</p>;
  return <form className="soon-form" onSubmit={event => { event.preventDefault(); setSent(true); }}>
    <label htmlFor="soon-email">Get one email when it opens</label>
    <div className="soon-form-row">
      <input id="soon-email" type="email" required autoComplete="email" placeholder="you@ucdavis.edu" value={email} onChange={event => setEmail(event.target.value)} />
      <button type="submit" className="button primary">Notify me</button>
    </div>
  </form>;
}

export function ComingSoon() {
  return <div className="soon">
    <header className="soon-top">
      <span className="brand"><LogoMark /><span>Aggie Marketplace</span></span>
      <span className="soon-when">Winter quarter 2027</span>
    </header>

    <main className="soon-main">
      <section className="soon-hero">
        <div className="soon-copy">
          <h1>Student furniture market opens <mark>January&nbsp;11.</mark></h1>
          <p>Buy and sell used furniture with other UC Davis students. Message the seller, then pick it up around Davis.</p>
          <NotifyForm />
        </div>
        <figure className="soon-poster">
          <Image src="/brand/coming-soon/cowch.svg" alt="The Aggie Marketplace cow sitting in an armchair" width={152} height={180} unoptimized priority />
          <figcaption className="price-tag">Mon, Jan 11</figcaption>
        </figure>
      </section>

      <ul className="soon-pieces" aria-label="The kind of furniture you'll find">
        {pieces.map(piece => <li key={piece.src}>
          <Image src={`/brand/coming-soon/${piece.src}.svg`} alt={piece.label} width={200} height={200} unoptimized />
          <span className="price-tag">{piece.price}</span>
        </li>)}
      </ul>

      <dl className="soon-facts">
        {facts.map(fact => <div key={fact.title}><dt>{fact.title}</dt><dd>{fact.copy}</dd></div>)}
      </dl>
    </main>

    <footer className="soon-foot">
      <span>Aggie Marketplace · Davis, California</span>
      <span><Link className="text-link" href="/privacy">Privacy</Link> <Link className="text-link" href="/terms">Terms</Link></span>
    </footer>
  </div>;
}
