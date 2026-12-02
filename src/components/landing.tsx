"use client";
import Link from "next/link";
import Image from "next/image";
import { useMarketplace } from "./marketplace-provider";
import { Icon, Shell } from "./ui";

const steps = [
  { icon: "shield", title: "Sign in with UC Davis Google", copy: "Your UC Davis Google account keeps the community to Aggies. No new password." },
  { icon: "sofa", title: "Find or list furniture", copy: "Browse secondhand pieces or post your own in minutes." },
  { icon: "pin", title: "Meet up around Davis", copy: "Arrange a safe local pickup — no shipping, no strangers far off." },
] as const;

const safety = [
  { icon: "shield", copy: "UC Davis Google accounts only." },
  { icon: "pin", copy: "Pickup only, around Davis — no shipping." },
  { icon: "close", copy: "Report and block anything that feels off." },
  { icon: "check", copy: "Moderators review every report." },
] as const;

export function Landing() {
  const { demo, restartPreviewOnboarding } = useMarketplace();
  const primary = { label: "Get started", href: "/welcome" };
  return <Shell>
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-hero-copy">
          <span className="eyebrow"><span className="tiny-dot" />FOR AGGIES, BY AGGIES</span>
          <h1>Your next place, furnished by Aggies.</h1>
          <p>Buy and sell secondhand furniture with UC Davis students — pickup right around Davis.</p>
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
        <ol className="landing-step-list">
          {steps.map(step => <li key={step.title} className="landing-step">
            <span className="landing-step-icon"><Icon name={step.icon} size={24} /></span>
            <h3>{step.title}</h3><p>{step.copy}</p>
          </li>)}
        </ol>
      </section>

      <section className="landing-discover" aria-labelledby="landing-discover-title">
        <h2 id="landing-discover-title" className="landing-section-title">Find what fits you</h2>
        <p className="landing-lead">Compare two pieces, and Discover learns what you like.</p>
        <div className="landing-compare" aria-hidden="true">
          <div className="landing-compare-card">
            <div className="landing-compare-image"><Image src="/images/chair.png" alt="" fill sizes="45vw" style={{ objectFit: "cover" }} /><span className="chip landing-sample">Sample</span></div>
            <h3>Reading chair</h3>
          </div>
          <div className="landing-compare-card">
            <div className="landing-compare-image"><Image src="/images/desk.png" alt="" fill sizes="45vw" style={{ objectFit: "cover" }} /><span className="chip landing-sample">Sample</span></div>
            <h3>Study desk</h3>
          </div>
        </div>
        <Link href="/discover" className="text-link">Try Discover<Icon name="arrow" size={18} /></Link>
      </section>

      <section className="landing-safety" aria-labelledby="landing-safety-title">
        <h2 id="landing-safety-title" className="landing-section-title">Safe by design</h2>
        <ul className="landing-safety-list">
          {safety.map(point => <li key={point.copy} className="landing-safety-item">
            <span className="landing-safety-icon"><Icon name={point.icon} size={20} /></span>{point.copy}
          </li>)}
        </ul>
        <Link href="/welcome" className="text-link">Read the community guidelines<Icon name="arrow" size={18} /></Link>
      </section>

      <section className="landing-sell" aria-labelledby="landing-sell-title">
        <div className="landing-sell-copy">
          <h2 id="landing-sell-title" className="landing-section-title">Moving out?</h2>
          <p>List a piece in a couple of minutes.</p>
        </div>
        <Link href="/welcome" className="button primary">List an item<Icon name="plus" size={18} /></Link>
      </section>

      <section className="landing-final">
        <h2 className="landing-section-title">Ready when you are.</h2>
        <Link href="/welcome" className="button primary">Get started<Icon name="arrow" size={18} /></Link>
        <p className="landing-footer-line">Made for the UC Davis community.</p>
        <p className="landing-footer-line"><Link href="/privacy" className="text-link">Privacy policy</Link> · <Link href="/terms" className="text-link">Terms of use</Link></p>
      </section>
    </div>
  </Shell>;
}
