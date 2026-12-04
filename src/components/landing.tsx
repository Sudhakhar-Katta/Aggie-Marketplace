"use client";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useMarketplace } from "./marketplace-provider";
import { Icon, PendingView, Shell } from "./ui";

// One photo story instead of three icon cards. Photos are the app's sample pictures, marked "Sample".
const story = [
  { image: "/images/landing/shelf.webp", title: "Find it", copy: "Browse secondhand pieces from students around Davis, or search for the one thing you need." },
  { image: "/images/landing/desk.webp", title: "Compare a few", copy: "Pick between two pieces at a time. Discover learns your taste and shows you more like it." },
  { image: "/images/landing/nightstand.webp", title: "Meet up and pick it up", copy: "Message the seller, agree on a public spot nearby, and collect it in person. No shipping." },
] as const;

// Two of the app's own sample listings (src/lib/sample-data.ts), so nothing here is made up.
const pair = [
  { key: "a", title: "Everyday reading chair", price: "$25", facts: "Like new · West Davis", image: "/images/landing/chair.webp" },
  { key: "b", title: "Compact linen loveseat", price: "$85", facts: "Good · Central Davis", image: "/images/landing/sofa.webp" },
] as const;

const trust = [
  { icon: "shield", copy: "UC Davis Google accounts only." },
  { icon: "pin", copy: "Pickup only, at public spots around Davis." },
  { icon: "close", copy: "Report or block anyone. Moderators review every report." },
] as const;

/** A small, working taste of Compare. It saves nothing and never touches the preference model. */
function ComparePreview() {
  const [picked, setPicked] = useState<string | null>(null);
  const choice = pair.find(item => item.key === picked);
  return <div className="landing-try">
    <div className="landing-try-pair" role="group" aria-label="Sample comparison">
      {pair.map(item => <div key={item.key} className={`landing-try-card${picked === item.key ? " is-picked" : ""}${picked && picked !== item.key ? " is-other" : ""}`}>
        <div className="landing-try-photo"><img src={item.image} alt="" width={720} height={540} loading="lazy" decoding="async" /><span className="chip landing-sample">Sample</span></div>
        <div className="landing-try-copy">
          <div className="landing-try-title"><h3>{item.title}</h3><strong>{item.price}</strong></div>
          <p>{item.facts}</p>
          <button type="button" className={`button${picked === item.key ? "" : " primary"}`} aria-pressed={picked === item.key} onClick={() => setPicked(item.key)}>{picked === item.key ? <><Icon name="check" size={18} />Chosen</> : "Choose this"}</button>
        </div>
      </div>)}
    </div>
    <p className="landing-try-result" aria-live="polite">{choice ? <>You picked the {choice.title.toLowerCase()}. In Discover, picks like this teach the app what you like. <Link href="/discover" className="text-link">Try Discover<Icon name="arrow" size={16} /></Link></> : "Tap the one you’d rather have."}</p>
  </div>;
}

export function Landing() {
  const { demo, restartPreviewOnboarding } = useMarketplace();
  const primary = { label: "Get started", href: "/welcome" };
  return <Shell>
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-hero-copy">
          <h1>Your next place, furnished by Aggies.</h1>
          <p>Buy and sell secondhand furniture with UC Davis students, with pickup right around Davis.</p>
          <div className="landing-cta">
            {/* In preview, starting onboarding from here is a fresh visitor: new preference id, new Compare pairs. */}
            <Link href={primary.href} className="button primary" onClick={() => { if (demo) restartPreviewOnboarding(); }}>{primary.label}<Icon name="arrow" size={18} /></Link>
            <Link href="/login" className="button">Sign in</Link>
          </div>
          {demo && <Link href="/browse" className="text-link landing-skip">Skip to the preview<Icon name="arrow" size={16} /></Link>}
        </div>
        <div className="landing-hero-image"><Image src="/images/hero.png" alt="" fill sizes="(max-width: 767px) 90vw, 50vw" style={{ objectFit: "cover" }} priority /></div>
      </section>

      <section className="landing-steps" aria-labelledby="landing-how">
        <h2 id="landing-how" className="landing-section-title">How it works</h2>
        <ol className="landing-story">
          {story.map((step, index) => <li key={step.title} className="landing-story-step">
            <div className="landing-story-photo"><img src={step.image} alt="" width={720} height={540} loading="lazy" decoding="async" /><span className="chip landing-sample">Sample</span></div>
            <div className="landing-story-copy"><span className="landing-story-number" aria-hidden="true">{index + 1}</span><h3>{step.title}</h3><p>{step.copy}</p></div>
          </li>)}
        </ol>
      </section>

      <section className="landing-discover" aria-labelledby="landing-discover-title">
        <div className="landing-discover-copy">
          <h2 id="landing-discover-title" className="landing-section-title">Which would you rather have?</h2>
          <p className="landing-lead">That&rsquo;s the whole idea behind Discover: pick between two pieces, and it learns what you like. Try it.</p>
        </div>
        <ComparePreview />
      </section>

      <section className="landing-trust" aria-label="Safety">
        <ul>
          {trust.map(point => <li key={point.copy}><Icon name={point.icon} size={22} />{point.copy}</li>)}
        </ul>
      </section>

      <section className="landing-sell" aria-labelledby="landing-sell-title">
        <div className="landing-sell-copy">
          <h2 id="landing-sell-title" className="landing-section-title">Moving out?</h2>
          <p>List a piece in a couple of minutes.</p>
        </div>
        <Link href="/welcome" className="button primary">List an item<Icon name="plus" size={18} /></Link>
      </section>

    </div>
    <PendingView />
  </Shell>;
}
