"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { comparisonConstraints, initialState, recommend, type PreferenceState } from "@/lib/preferences";
import { defaultShoppingFilters, isUnread, previewText, priceLabel, sortConversations, type Conversation, type Listing } from "@/lib/domain";
import { preferenceStorageKey, useMarketplace } from "./marketplace-provider";
import { EmptyState, FurnitureGrid, Icon, LoadingState, Shell } from "./ui";
import { GettingStartedChecklist } from "./getting-started-checklist";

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

  const firstName = (user?.displayName || "").trim().split(/\s+/)[0] || "Aggie";
  const intent = onboarding?.intent ?? "both";
  const supportLine = intent === "sell" ? "Here's how your listings are doing." : "Here's what's new for your place.";

  // Picks: ranked recommendations from real inventory (minus blocked sellers and your own listings).
  const generation = useRef(0);
  useEffect(() => {
    const active = ++generation.current;
    setLoading(true);
    const pool = listings.filter(l => !blocked.includes(l.ownerId) && l.ownerId !== uid);
    const shoppingFilters = { ...defaultShoppingFilters, maxPrice: onboarding?.maxPrice ?? null, condition: onboarding?.minCondition ?? "", area: onboarding?.area ?? "" };
    const localPicks = () => {
      let state: PreferenceState = initialState();
      try {
        const raw = preferenceUid ? localStorage.getItem(preferenceStorageKey(preferenceUid)) : null;
        if (raw) { const parsed = JSON.parse(raw)?.state; if (parsed) state = parsed; }
      } catch { /* fall back to a fresh model */ }
      try { return recommend(pool, uid, comparisonConstraints(shoppingFilters), state).slice(0, 8); }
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
          if (active === generation.current) { setPicks((data.recommendations as Listing[]).slice(0, 8)); setLoading(false); }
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

  const picksCard = (
    <section className="profile-panel dashboard-card dashboard-picks" aria-labelledby="dash-picks">
      <div className="dashboard-card-head">
        <div><span className="eyebrow">PICKED FOR YOU</span><h2 id="dash-picks">Picks for you</h2></div>
        <Link className="text-link" href="/discover">Teach Discover more<Icon name="arrow" size={14} /></Link>
      </div>
      {loading ? <LoadingState label="Finding picks for you" count={4} />
        : picks.length ? <><FurnitureGrid listings={picks} /><Link className="text-link dashboard-more" href="/browse">See all<Icon name="arrow" size={14} /></Link></>
          : <EmptyState icon="sparkles" title="Nothing to show yet" action={<Link href="/browse" className="button primary">Browse furniture<Icon name="arrow" size={18} /></Link>}>As new listings arrive, your best matches will appear here.</EmptyState>}
    </section>
  );

  const listingsCard = (
    <section className="profile-panel dashboard-card dashboard-listings" aria-labelledby="dash-listings">
      <div className="dashboard-card-head">
        <div><span className="eyebrow">YOUR LISTINGS</span><h2 id="dash-listings">Your listings</h2></div>
        <Link className="text-link" href="/sell">List another<Icon name="plus" size={14} /></Link>
      </div>
      {own.length ? <ul className="dashboard-list">
        {own.map(l => {
          const action = needsConfirmation(conversations, l.id, uid);
          return <li key={l.id} className="dashboard-row">
            <Link className="dashboard-row-main" href={`/listings/${l.id}`}>
              <span className="dashboard-row-title">{l.title}</span>
              <span className="dashboard-row-meta">{statusLabels[l.status]}{l.hidden ? " · Hidden for review" : ""} · {priceLabel(l.price)}</span>
            </Link>
            {action && <span className="dashboard-badge">Action needed</span>}
          </li>;
        })}
      </ul> : <EmptyState icon="box" title="You haven't listed anything yet" action={<Link href="/sell" className="button primary">Sell furniture<Icon name="plus" size={18} /></Link>}>Pass your old favorites on to another Aggie.</EmptyState>}
    </section>
  );

  const inboxCard = (
    <section className="profile-panel dashboard-card dashboard-inbox" aria-labelledby="dash-inbox">
      <div className="dashboard-card-head">
        <div><span className="eyebrow">MESSAGES</span><h2 id="dash-inbox">Inbox{unread > 0 && <span className="count unread-count" aria-label={`${unread} unread`}>{unread}</span>}</h2></div>
        <Link className="text-link" href="/inbox">Open inbox<Icon name="arrow" size={14} /></Link>
      </div>
      {recent.length ? <ul className="dashboard-list">
        {recent.map(c => {
          const other = c.buyerId === uid ? c.sellerName : c.buyerName;
          const fresh = isUnread(c, uid);
          return <li key={c.id} className={`dashboard-row ${fresh ? "is-unread" : ""}`}>
            <Link className="dashboard-row-main" href={`/inbox?conversation=${c.id}`}>
              <span className="dashboard-row-title">{other}{fresh && <span className="dashboard-dot" aria-label="Unread" />}</span>
              <span className="dashboard-row-meta">{previewText(c, uid)}</span>
            </Link>
          </li>;
        })}
      </ul> : <EmptyState icon="message" title="No messages yet" action={<Link href="/browse" className="button primary">Browse furniture<Icon name="arrow" size={18} /></Link>}>Start a conversation with a seller to see it here.</EmptyState>}
    </section>
  );

  const savedCard = (
    <section className="profile-panel dashboard-card dashboard-saved" aria-labelledby="dash-saved">
      <div className="dashboard-card-head">
        <div><span className="eyebrow">KEPT CLOSE</span><h2 id="dash-saved">Saved{saved.length > 0 && <span className="count" aria-label={`${saved.length} saved`}>{saved.length}</span>}</h2></div>
        <Link className="text-link" href="/saved">See all saved<Icon name="arrow" size={14} /></Link>
      </div>
      {savedListings.length ? <FurnitureGrid listings={savedListings} />
        : <EmptyState icon="heart" title="Nothing saved yet" action={<Link href="/browse" className="button primary">Browse furniture<Icon name="arrow" size={18} /></Link>}>Tap the heart on any listing to keep it here for later.</EmptyState>}
    </section>
  );

  return <Shell>
    <div className="page-container dashboard">
      <header className="page-heading dashboard-greeting">
        <span className="eyebrow">YOUR HOME BASE</span>
        <h1>Hi, {firstName}</h1>
        <p>{supportLine}</p>
      </header>

      <GettingStartedChecklist />

      {seller && listingsCard}
      {picksCard}
      {inboxCard}
      {savedCard}
      {!seller && listingsCard}

      <section className="profile-panel dashboard-card dashboard-actions" aria-labelledby="dash-actions">
        <h2 id="dash-actions">Quick actions</h2>
        <div className="dashboard-action-grid">
          <Link className="button dashboard-action" href="/browse"><Icon name="sofa" size={20} />Browse</Link>
          <Link className="button dashboard-action" href="/discover"><Icon name="sparkles" size={20} />Discover</Link>
          <Link className="button dashboard-action" href="/sell"><Icon name="plus" size={20} />Sell</Link>
          <Link className="button dashboard-action" href="/welcome?edit=1"><Icon name="user" size={20} />Edit your setup</Link>
        </div>
        {demo && <p className="field-help" style={{ marginTop: 16 }}>Exploring the preview? <button type="button" className="text-button" onClick={() => { resetPreview(); window.location.assign("/"); }}>Reset preview</button> to start over as a new visitor with fresh Compare pairs.</p>}
      </section>
    </div>
  </Shell>;
}
