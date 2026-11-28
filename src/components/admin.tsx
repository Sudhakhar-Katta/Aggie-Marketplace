"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { priceLabel, REPORTS_TO_HIDE, type Listing } from "@/lib/domain";
import { getFirebase } from "@/lib/firebase";
import { behaviorLabels, scoreAll, type TrustBehavior } from "@/lib/trust";
import { simulate } from "@/lib/trust-sim";
import { useMarketplace, type ModerationAction } from "./marketplace-provider";
import { AccessGate, EmptyState, FurniturePhoto, Icon, Shell } from "./ui";

function ReviewCard({ listing }: { listing: Listing }) {
  const { reports, moderateListing, hideSellerListings, notify } = useMarketplace();
  const [busy, setBusy] = useState(false);
  const open = reports.filter(report => report.listingId === listing.id && report.status === "open").sort((a, b) => a.createdAt - b.createdAt);
  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    try { await task(); } catch (error) { notify((error as Error).message); } finally { setBusy(false); }
  }
  const act = (action: ModerationAction) => run(() => moderateListing(listing, action));
  return <article className="review-card" aria-label={`Review ${listing.title}`}>
    <FurniturePhoto src={listing.imageUrls[0]} title={listing.title} />
    <div className="review-copy">
      <div className="review-title"><h3><Link href={`/listings/${listing.id}`}>{listing.title}</Link></h3><span className={`review-badge ${listing.hidden ? "is-hidden" : ""}`}>{listing.hidden ? "Hidden" : "Visible"}</span></div>
      <p className="field-help">{priceLabel(listing.price)} · {listing.status} · {listing.area} · Seller: {listing.ownerName}</p>
      <p className="field-help">{listing.reportCount} open report{listing.reportCount === 1 ? "" : "s"}{listing.hidden && listing.reportCount >= REPORTS_TO_HIDE ? " · hidden automatically" : ""}</p>
      {open.length > 0 ? <ul className="review-reasons">{open.map(report => <li key={report.id}>“{report.reason}” <span>· {new Date(report.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}</span></li>)}</ul> : <p className="field-help">No open reports{listing.hidden ? ". Hidden by a moderator." : "."}</p>}
      <div className="review-actions">
        <button className="button" disabled={busy} onClick={() => void act("restore")}>{listing.hidden ? "Restore listing" : "Dismiss reports"}</button>
        {!listing.hidden && <button className="button" disabled={busy} onClick={() => void act("hide")}>Hide</button>}
        {listing.status !== "sold" && <button className="button danger" disabled={busy} onClick={() => void act("remove")}>Take down</button>}
        <button className="button danger" disabled={busy} onClick={() => void run(() => hideSellerListings(listing.ownerId))}>Hide all from seller</button>
      </div>
      <details className="review-help"><summary>Block this seller from signing in</summary><p>In the Firebase console, open Authentication → Users, search for this user ID and choose “Disable account”: <code>{listing.ownerId}</code></p></details>
    </div>
  </article>;
}

/** The parts of a trustScores/{uid} document the moderation page shows. */
interface TrustRow { uid: string; displayName: string; score: number; behaviors: TrustBehavior[]; reasons: string[]; eventCount: number; accountAgeDays: number; demo: boolean }
const TRUST_PREVIEW_COUNT = 5;

function TrustCard({ row }: { row: TrustRow }) {
  return <article className="review-card trust-card" aria-label={`Review ${row.displayName}`}>
    <div className="trust-score" aria-label={`Suspicion score ${row.score} out of 100`}><strong>{row.score}</strong><span>/100</span></div>
    <div className="review-copy">
      <div className="review-title"><h3>{row.displayName}</h3>{row.demo && <span className="review-badge">Simulated</span>}{row.behaviors.map(behavior => <span key={behavior} className="review-badge is-hidden">{behaviorLabels[behavior]}</span>)}</div>
      <p className="field-help">{row.eventCount} trust event{row.eventCount === 1 ? "" : "s"} · account {row.accountAgeDays} day{row.accountAgeDays === 1 ? "" : "s"} old</p>
      <ul className="review-reasons">{row.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
      <details className="review-help"><summary>What to do next</summary><p>Read their conversations and reports before acting. Nothing has been restricted automatically. To stop them signing in, open Authentication → Users in the Firebase console and disable this user ID: <code>{row.uid}</code></p></details>
    </div>
  </article>;
}

/** People the trust score suggests a moderator should look at. Read-only: the score never acts on its own. */
function TrustReviewSection() {
  const { demo, admin } = useMarketplace();
  const [rows, setRows] = useState<TrustRow[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    if (!admin) return;
    if (demo) {
      // Preview: score the deterministic simulated population (there is no real activity yet).
      const now = Date.now();
      const sim = simulate({ seed: 1, now });
      const names = new Map(sim.users.map(user => [user.uid, user.displayName]));
      setRows(scoreAll(sim.users, sim.events, { now }).filter(score => score.needsReview)
        .map(score => ({ ...score, displayName: names.get(score.uid) ?? score.uid, demo: true })));
      return;
    }
    const { db } = getFirebase();
    return onSnapshot(query(collection(db, "trustScores"), where("needsReview", "==", true)),
      snapshot => setRows(snapshot.docs.map(item => ({ uid: item.id, displayName: item.id, score: 0, behaviors: [], reasons: [], eventCount: 0, accountAgeDays: 0, demo: false, ...item.data() }) as TrustRow).sort((a, b) => b.score - a.score)),
      () => setRows([]));
  }, [demo, admin]);
  const shown = rows && !showAll ? rows.slice(0, TRUST_PREVIEW_COUNT) : rows;
  return <section className="review-section" aria-labelledby="trust-heading"><h2 id="trust-heading">People to review{rows ? ` (${rows.length})` : ""}</h2>
    <p className="info-note">The trust score looks for no-shows, fake payments, condition overstated by a grade or more, price raised at pickup and unsafe meetups. It only suggests who to look at: you decide, and no one is blocked automatically.{demo ? " In the preview these are simulated students." : ""}</p>
    {rows === null ? <p className="field-help">Loading trust scores…</p> : rows.length === 0 ? <p className="info-note">No one needs review right now.</p> : <>
      {shown!.map(row => <TrustCard key={row.uid} row={row} />)}
      {rows.length > TRUST_PREVIEW_COUNT && <button className="button" onClick={() => setShowAll(value => !value)}>{showAll ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </>}
  </section>;
}

export function AdminPage() {
  const { demo, admin, listings } = useMarketplace();
  const flagged = listings.filter(item => item.hidden || item.reportCount > 0);
  const hidden = flagged.filter(item => item.hidden && item.status !== "sold");
  const visible = flagged.filter(item => !item.hidden);
  const takenDown = flagged.filter(item => item.hidden && item.status === "sold");
  return <Shell><div className="page-container"><header className="page-heading"><span className="eyebrow">KEEPING THE COMMUNITY SAFE</span><h1>Moderation.</h1><p>Listings are hidden automatically after {REPORTS_TO_HIDE} reports from different students. Review them here.</p></header>
    <AccessGate>{!admin ? <EmptyState icon="shield" title="This page isn’t here." action={<Link href="/browse" className="button primary">Browse furniture</Link>}>The page may have moved, or the link may be incorrect.</EmptyState> : <>
      {demo && <p className="info-note">Local preview: reports and moderation actions stay in this browser. In connected mode only students with an <code>admins/&#123;uid&#125;</code> document see this page.</p>}
      <section className="review-section" aria-labelledby="hidden-heading"><h2 id="hidden-heading">Hidden, waiting for review ({hidden.length})</h2>
        {hidden.length ? hidden.map(listing => <ReviewCard key={listing.id} listing={listing} />) : <p className="info-note">Nothing to review right now.</p>}</section>
      <section className="review-section" aria-labelledby="visible-heading"><h2 id="visible-heading">Reported but still visible ({visible.length})</h2>
        {visible.length ? visible.map(listing => <ReviewCard key={listing.id} listing={listing} />) : <p className="info-note">No other reported listings.</p>}</section>
      {takenDown.length > 0 && <section className="review-section" aria-labelledby="removed-heading"><h2 id="removed-heading">Taken down ({takenDown.length})</h2>
        {takenDown.map(listing => <ReviewCard key={listing.id} listing={listing} />)}</section>}
      <TrustReviewSection />
    </>}</AccessGate>
  </div></Shell>;
}
