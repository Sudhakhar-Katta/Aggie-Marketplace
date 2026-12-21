"use client";
import Link from "next/link";
import { Countdown, listedLine, useLaunch } from "./launch";
import { useMarketplace } from "./marketplace-provider";
import { Shell } from "./ui";

/** What Browse, Discover, Saved and other people's listings show before launch. */
export function OpensSoon({ title = "Browsing" }: { title?: string }) {
  const { member, demo } = useMarketplace();
  const { day, listed } = useLaunch();
  const signedIn = member || demo;
  return <Shell><div className="page-container early-page">
    <section className="early-panel" aria-labelledby="early-title">
      <p className="early-kicker">Early sellers</p>
      <h1 id="early-title">{title} opens <em>{day}</em>.</h1>
      <p>Selling is open now, so there&rsquo;s plenty to buy on day one. List something you&rsquo;re moving out with and it&rsquo;ll be up when everyone arrives.{signedIn ? ` ${listedLine(listed)}` : ""}</p>
      <Countdown />
      <div className="early-actions">
        <Link href={signedIn ? "/sell" : "/welcome"} className="button primary has-arrow">{signedIn ? "List an item" : "Start listing"}</Link>
        {signedIn ? <Link href="/dashboard" className="text-link">Go to your dashboard</Link> : <Link href="/login" className="text-link">I already have an account</Link>}
      </div>
    </section>
    {/* eslint-disable-next-line @next/next/no-img-element -- a small static SVG drawing */}
    <img className="early-drawing" src="/images/drawings/armchair.svg" alt="" width={260} height={260} aria-hidden="true" />
  </div></Shell>;
}

