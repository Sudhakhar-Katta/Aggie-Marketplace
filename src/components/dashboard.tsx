"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { comparisonConstraints, initialState, recommend, validateState, type PreferenceState } from "@/lib/preferences";
import { defaultShoppingFilters, isUnread, previewText, priceLabel, sortConversations, type Conversation, type Listing } from "@/lib/domain";
import { preferenceStorageKey, useMarketplace } from "./marketplace-provider";
import { EmptyState, FurnitureGrid, LoadingState, Shell, TilePhoto } from "./ui";
import { GettingStartedChecklist } from "./getting-started-checklist";
import { Countdown, listedLine, useLaunch } from "./launch";
import { InviteForm } from "./opens-soon";

/** "Seating, desks & tables and storage under $50 in West Davis." from the saved setup, or null when it's empty. */
function setupSummary(onboarding: { categories: string[]; maxPrice: number | null; area: string } | null): string | null {
  if (!onboarding) return null;
  const things = onboarding.categories.map((c, i) => i === 0 ? c : c.toLowerCase());
  const list = things.length > 1 ? `${things.slice(0, -1).join(", ")} and ${things[things.length - 1]}` : things[0] ?? "";
  const budget = onboarding.maxPrice === null ? "" : onboarding.maxPrice === 0 ? "for free" : `under ${priceLabel(onboarding.maxPrice)}`;
  const where = onboarding.area ? `in ${onboarding.area}` : "";
  const line = [list || (budget || where ? "Furniture" : ""), budget, where].filter(Boolean).join(" ");
  return line ? `${line}.` : null;
}

const statusLabels: Record<Listing["status"], string> = { available: "Available", reserved: "Reserved", sold: "Sold" };

/** Read-only: does an accepted exchange on this listing still need THIS user's confirmation? */
function needsConfirmation(conversations: Conversation[], listingId: string, uid: string): boolean {
  return conversations.some(c => {
    if (c.listingId !== listingId || c.requestStatus !== "accepted") return false;
    if (c.failedMeetup && !c.failedMeetup.resolvedAt) return false; // paused by an open meetup issue
    return uid === c.buyerId ? !c.buyerConfirmedAt : !c.sellerConfirmedAt;
  });
}

export function Dashboard() {
  const { demo, user, uid, preferenceUid, listings, saved, blocked, conversations, unread, onboarding, resetPreview } = useMarketplace();
  const [picks, setPicks] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const launch = useLaunch();

  const firstName = (user?.displayName || "").trim().split(/\s+/)[0] || "Aggie";
  const intent = onboarding?.intent ?? "both";
  const supportLine = launch.locked ? `Aggie Marketplace opens ${launch.day}. Your account is ready.` : launch.closed ? `Selling is open early. Browsing opens ${launch.day}.` : intent === "sell" ? "Here’s how your listings are doing." : setupSummary(onboarding) ?? "Here’s what’s new near campus.";

  // Picks: ranked recommendations from real inventory (minus blocked sellers and your own listings).
  const generation = useRef(0);
  useEffect(() => {
    const active = ++generation.current;
    setLoading(true);
    // Like the welcome finish screen: only the categories chosen in setup (all of them when none were chosen).
    const chosen = onboarding?.categories ?? [];
    const pool = listings.filter(l => !blocked.includes(l.ownerId) && l.ownerId !== uid && (!chosen.length || chosen.includes(l.category)));
    const shoppingFilters = { ...defaultShoppingFilters, maxPrice: onboarding?.maxPrice ?? null, condition: onboarding?.minCondition ?? "", area: onboarding?.area ?? "" };
    const rank = (state: PreferenceState) => recommend(pool, uid, comparisonConstraints(shoppingFilters), state).slice(0, 8);
    const localPicks = () => {
      let state: PreferenceState = initialState();
      try {
        const raw = preferenceUid ? localStorage.getItem(preferenceStorageKey(preferenceUid)) : null;
        if (raw) { const parsed = JSON.parse(raw)?.state; if (parsed) state = parsed; }
      } catch { /* fall back to a fresh model */ }
      try { return rank(state); }
      catch { return []; }
    };
    (async () => {
      if (!demo && user) {
        try {
          const response = await fetch("/api/preferences", { method: "POST", cache: "no-store",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
            body: JSON.stringify({ action: "next", constraints: comparisonConstraints(shoppingFilters) }) });
          const data = await response.json();
          if (!response.ok || !Array.isArray(data.recommendations)) throw new Error("unavailable");
          // The server ranks one category at a time, so with several chosen, rank them here with the server's model.
          let ranked = (data.recommendations as Listing[]).slice(0, 8);
          if (chosen.length) { validateState(data.state); ranked = rank(data.state as PreferenceState); }
          if (active === generation.current) { setPicks(ranked); setLoading(false); }
          return;
        } catch { /* fall back to the local ranker below */ }
      }
      if (active === generation.current) { setPicks(localPicks()); setLoading(false); }
    })();
  }, [demo, user, uid, preferenceUid, listings, blocked, onboarding]);

  const recent = sortConversations(conversations).slice(0, 3);
  const savedListings = listings.filter(l => saved.includes(l.id) && !blocked.includes(l.ownerId)).slice(0, 4);
  const own = listings.filter(l => l.ownerId === uid);

  const seller = intent === "sell" || intent === "both";

  const head = (id: string, title: React.ReactNode, link: React.ReactNode) => <div className="section-head"><h2 id={id}>{title}</h2>{link}</div>;

  const picksCard = (
    <section className="dashboard-card dashboard-picks" aria-labelledby="dash-picks">
      {head("dash-picks", "Picks for you", <Link className="text-link" href="/browse">See all</Link>)}
      {loading ? <LoadingState label="Finding picks for you" count={4} />
        : picks.length ? <><FurnitureGrid listings={picks.slice(0, 4)} /><p className="field-help">Sharpen these by <Link className="text-link" href="/discover">comparing a few pairs in Discover</Link>.</p></>
          : <EmptyState title="Nothing to show yet" action={<Link href="/browse" className="text-link">Browse furniture</Link>}>As new listings arrive, your best matches will appear here.</EmptyState>}
    </section>
  );

  // Before launch: no picks or saved pieces yet, so the main column says when browsing opens and asks for a listing.
  const earlyCard = (
    <section className="dashboard-card dashboard-early" aria-labelledby="dash-early">
      <p className="early-kicker">Early sellers</p>
      <h2 id="dash-early">{launch.ownListed ? <>Your pieces go live <em>{launch.day}</em>.</> : <>List now, sell <em>{launch.day}</em>.</>}</h2>
      <p>Browsing opens to every UC Davis student on {launch.day}. Anything you list before then is waiting for them on day one. {listedLine(launch.listed)}</p>
      <div className="early-actions"><Link href="/sell" className="button primary has-arrow">{launch.ownListed ? "List another" : "List an item"}</Link></div>
    </section>
  );

  // Before launch without an invite: the countdown and the invite box, nothing else to do yet.
  const lockedCard = (
    <section className="dashboard-card dashboard-early" aria-labelledby="dash-locked">
      <p className="early-kicker">Coming soon</p>
      <h2 id="dash-locked">See you <em>{launch.day}</em>.</h2>
      <p>Browsing and selling open to every UC Davis student then. Until then, only invited students can list. Got an invite code? Enter it here.</p>
      <Countdown />
      <InviteForm />
    </section>
  );

  const listingsCard = (
    <section className="dashboard-card dashboard-listings" aria-labelledby="dash-listings">
      {head("dash-listings", "Your listings", <Link className="text-link" href="/sell">List another</Link>)}
      {own.length ? <ul className="dashboard-list">
        {own.map(l => {
          const action = needsConfirmation(conversations, l.id, uid);
          return <li key={l.id} className="dashboard-row">
            <Link className="dashboard-row-main" href={`/listings/${l.id}`}>
              <span className="dashboard-row-thumb"><TilePhoto listing={l} sizes="64px" label={false} /></span>
              <span><span className="dashboard-row-title">{l.title}</span>
              <span className="dashboard-row-meta">{statusLabels[l.status]}{l.hidden ? " · Hidden for review" : ""} · {priceLabel(l.price)}</span></span>
            </Link>
            {action && <span className="dashboard-badge">Action needed</span>}
          </li>;
        })}
      </ul> : <EmptyState title="You haven't listed anything yet" action={<Link href="/sell" className="text-link">Sell an item</Link>}>Moving out? A listing takes a couple of minutes.</EmptyState>}
    </section>
  );

  const inboxCard = (
    <section className="dashboard-card dashboard-inbox" aria-labelledby="dash-inbox">
      {head("dash-inbox", <>Inbox{unread > 0 && <span className="count unread-count" aria-label={`${unread} unread`}>{unread}</span>}</>, <Link className="text-link" href="/inbox">Open</Link>)}
      {recent.length ? <ul className="dashboard-list">
        {recent.map(c => {
          const other = c.buyerId === uid ? c.sellerName : c.buyerName;
          const fresh = isUnread(c, uid);
          const item = listings.find(l => l.id === c.listingId);
          return <li key={c.id} className={`dashboard-row ${fresh ? "is-unread" : ""}`}>
            <Link className="dashboard-row-main" href={`/inbox?conversation=${c.id}`}>
              {item && <span className="dashboard-row-thumb"><TilePhoto listing={item} sizes="64px" label={false} /></span>}
              <span><span className="dashboard-row-title">{other} · {c.listingTitle}</span>
              <span className="dashboard-row-meta">{previewText(c, uid)}</span></span>
            </Link>
            {fresh && <span className="dashboard-badge" aria-label="Unread">New</span>}
          </li>;
        })}
      </ul> : launch.closed ? <EmptyState title="No messages yet">When browsing opens, buyers&rsquo; messages about your listings show up here.</EmptyState>
        : <EmptyState title="No messages yet" action={<Link href="/browse" className="text-link">Browse furniture</Link>}>Message a seller from any listing and the conversation shows up here.</EmptyState>}
    </section>
  );

  const savedCard = (
    <section className="dashboard-card dashboard-saved" aria-labelledby="dash-saved">
      {head("dash-saved", <>Saved{saved.length > 0 && <span className="count" aria-label={`${saved.length} saved`}>{saved.length}</span>}</>, <Link className="text-link" href="/saved">See all</Link>)}
      {savedListings.length ? <FurnitureGrid listings={savedListings} />
        : <EmptyState title="Nothing saved yet" action={<Link href="/browse" className="text-link">Browse furniture</Link>}>Tap the heart on any listing to keep it here.</EmptyState>}
    </section>
  );

  return <Shell>
    <div className="page-container dashboard">
      <header className="page-heading dashboard-greeting">
        <h1>Hi, <em>{firstName}</em></h1>
        <p>{supportLine} <Link className="text-link" href="/welcome?edit=1">Edit your setup</Link></p>
      </header>

      {launch.locked ? <div className="dashboard-locked">{lockedCard}</div> : launch.closed && launch.canSell === null ? <LoadingState label="Loading your dashboard" count={2} /> : <div className="dashboard-columns">
        <div className="dashboard-main">
          {launch.closed ? <>{earlyCard}{own.length > 0 && listingsCard}</> : <>
            {seller && own.length > 0 && listingsCard}
            {picksCard}
            {savedCard}
          </>}
        </div>
        <div className="dashboard-side">
          <GettingStartedChecklist />
          {inboxCard}
          {(launch.closed ? own.length === 0 : !(seller && own.length > 0)) && listingsCard}
          {demo && <p className="field-help dashboard-reset">Exploring the preview? <button type="button" className="text-button" onClick={() => { resetPreview(); window.location.assign("/"); }}>Reset preview</button> to start over as a new visitor with fresh Compare pairs.</p>}
        </div>
      </div>}
    </div>
  </Shell>;
}
