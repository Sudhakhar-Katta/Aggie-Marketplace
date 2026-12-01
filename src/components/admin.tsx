"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, doc, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { priceLabel, REPORTS_TO_HIDE, type Listing } from "@/lib/domain";
import { botCheckEnabled, getFirebase } from "@/lib/firebase";
import { behaviorLabels, chatFlagLabels, decisionLabels, previewChatFlags, previewFindings, previewTrustScores, suggestedActionLabels, type AiConditionReport, type ChatFlag, type ModeratorDecision, type TrustFinding, type TrustScoreDoc } from "@/lib/trust";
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

type TrustRow = Pick<TrustScoreDoc, "uid" | "displayName" | "score" | "behaviors" | "reasons" | "eventCount" | "accountAgeDays" | "demo">;
const TRUST_PREVIEW_COUNT = 5;

function FindingPanel({ finding, onDecide }: { finding: TrustFinding; onDecide: (decision: ModeratorDecision) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const { notify } = useMarketplace();
  async function decide(decision: ModeratorDecision) {
    setBusy(true);
    try { await onDecide(decision); } catch (error) { notify((error as Error).message); } finally { setBusy(false); }
  }
  return <div className="trust-finding" aria-label="Claude's review">
    <p className="trust-finding-head"><strong>Claude's review</strong> <span className={`review-badge ${finding.suggestedAction === "warn" ? "is-hidden" : ""}`}>Suggests: {suggestedActionLabels[finding.suggestedAction]}</span> <span className="field-help">{finding.confidence} confidence · score {finding.scoreAtReview} when reviewed</span></p>
    <p>{finding.summary}</p>
    {finding.evidence.length > 0 && <ul className="review-reasons">{finding.evidence.map((item, index) => <li key={index}>“{item.quote}” <span>· {item.why}</span></li>)}</ul>}
    {finding.conditionChecks.filter(check => check.assessment !== "cannot-tell").map((check, index) => <p key={index} className="field-help">{check.listing}: listed {check.statedCondition}, {check.assessment === "matches" ? "photos match" : "looks worse than stated"}. {check.note}</p>)}
    {finding.caveats && <p className="field-help">Caveats: {finding.caveats}</p>}
    {finding.moderatorDecision ? <p role="status" className="field-help">Decision: <strong>{decisionLabels[finding.moderatorDecision]}</strong>{finding.decidedAt ? ` · ${new Date(finding.decidedAt).toLocaleDateString([], { month: "short", day: "numeric" })}` : ""}</p>
      : <div className="review-actions">
        <button className="button danger" disabled={busy} onClick={() => void decide("warned")}>I warned them</button>
        <button className="button" disabled={busy} onClick={() => void decide("needs-review")}>Needs more review</button>
        <button className="button" disabled={busy} onClick={() => void decide("no-action")}>No action</button>
      </div>}
  </div>;
}

function TrustCard({ row, finding, onDecide }: { row: TrustRow; finding?: TrustFinding; onDecide: (uid: string, decision: ModeratorDecision) => Promise<void> }) {
  return <article className="review-card trust-card" aria-label={`Review ${row.displayName}`}>
    <div className="trust-score" aria-label={`Suspicion score ${row.score} out of 100`}><strong>{row.score}</strong><span>/100</span></div>
    <div className="review-copy">
      <div className="review-title"><h3>{row.displayName}</h3>{row.demo && <span className="review-badge">Simulated</span>}{row.behaviors.map(behavior => <span key={behavior} className="review-badge is-hidden">{behaviorLabels[behavior]}</span>)}</div>
      <p className="field-help">{row.eventCount} trust event{row.eventCount === 1 ? "" : "s"} · account {row.accountAgeDays} day{row.accountAgeDays === 1 ? "" : "s"} old</p>
      <ul className="review-reasons">{row.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
      {finding ? <FindingPanel finding={finding} onDecide={decision => onDecide(row.uid, decision)} />
        : <p className="field-help">Claude hasn't reviewed this student yet. It runs when the trust agent is running (<code>python -m ml.trust.agent</code>).</p>}
      <details className="review-help"><summary>How to act</summary><p>Read their conversations and reports before acting. Nothing has been restricted automatically. To stop them signing in, open Authentication → Users in the Firebase console and disable this user ID: <code>{row.uid}</code></p></details>
    </div>
  </article>;
}

/** People the trust agent (Python, ml/trust/) suggests a moderator should look at, with Claude's findings. */
function TrustReviewSection() {
  const { demo, admin, uid } = useMarketplace();
  const [rows, setRows] = useState<TrustRow[] | null>(null);
  const [findings, setFindings] = useState<Record<string, TrustFinding>>({});
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    if (!admin) return;
    if (demo) {
      // Preview: no Firebase, so show what the Python agent exported (ml/trust/export_preview.py).
      setRows(previewTrustScores);
      setFindings(Object.fromEntries(previewFindings.map(finding => [finding.uid, finding])));
      return;
    }
    const { db } = getFirebase();
    const stops = [
      onSnapshot(query(collection(db, "trustScores"), where("band", "in", ["review", "watch"])),
        snapshot => setRows(snapshot.docs.map(item => ({ uid: item.id, displayName: item.id, score: 0, behaviors: [], reasons: [], eventCount: 0, accountAgeDays: 0, demo: false, ...item.data() }) as TrustRow).sort((a, b) => b.score - a.score)),
        () => setRows([])),
      onSnapshot(collection(db, "trustFindings"), snapshot => setFindings(Object.fromEntries(snapshot.docs.map(item => [item.id, { uid: item.id, ...item.data() } as TrustFinding]))), () => undefined),
    ];
    return () => stops.forEach(stop => stop());
  }, [demo, admin]);
  async function decide(subject: string, decision: ModeratorDecision) {
    const patch = { moderatorDecision: decision, decidedBy: uid, decidedAt: Date.now(), status: "decided" as const };
    if (demo) { setFindings(current => ({ ...current, [subject]: { ...current[subject], ...patch } })); return; }
    await updateDoc(doc(getFirebase().db, "trustFindings", subject), patch);
  }
  const ordered = rows ? [...rows].sort((a, b) => Number(Boolean(findings[b.uid] && !findings[b.uid].moderatorDecision)) - Number(Boolean(findings[a.uid] && !findings[a.uid].moderatorDecision)) || b.score - a.score) : null;
  const shown = ordered && !showAll ? ordered.slice(0, TRUST_PREVIEW_COUNT) : ordered;
  const reviewed = rows ? rows.filter(row => findings[row.uid]).length : 0;
  return <section className="review-section" aria-labelledby="trust-heading"><h2 id="trust-heading">People to review{rows ? ` (${rows.length})` : ""}</h2>
    <p className="info-note">The trust agent scores no-shows, fake payments, condition overstated by a grade or more, price raised at pickup and unsafe meetups, then Claude reads the flagged person's chats, reports and listing photos and suggests what to do. You decide; no one is blocked automatically.{demo ? " In the preview these are simulated students." : ""}{rows ? ` Claude has reviewed ${reviewed} of ${rows.length}.` : ""}</p>
    {ordered === null ? <p className="field-help">Loading trust scores…</p> : ordered.length === 0 ? <p className="info-note">No one needs review right now.</p> : <>
      {shown!.map(row => <TrustCard key={row.uid} row={row} finding={findings[row.uid]} onDecide={decide} />)}
      {ordered.length > TRUST_PREVIEW_COUNT && <button className="button" onClick={() => setShowAll(value => !value)}>{showAll ? "Show fewer" : `Show all ${ordered.length}`}</button>}
    </>}
  </section>;
}

/** These reports add no points, so without this section, moderators might never see them. */
function AiConditionReportsSection() {
  const { demo, admin, listings, notify } = useMarketplace();
  const [reports, setReports] = useState<AiConditionReport[]>([]);
  useEffect(() => {
    if (demo || !admin) return;
    return onSnapshot(query(collection(getFirebase().db, "trustEvents"), where("conditionSource", "==", "ai-estimate")),
      snapshot => setReports(snapshot.docs.map(item => item.data() as AiConditionReport).sort((a, b) => b.createdAt - a.createdAt)),
      () => notify("Unable to load reports about AI-estimated conditions."));
  }, [demo, admin, notify]);
  if (!reports.length) return null;
  return <section className="review-section" aria-labelledby="ai-condition-heading"><h2 id="ai-condition-heading">Reports about AI-estimated conditions ({reports.length})</h2>
    <p className="info-note">These buyers said the item was worse than its AI-estimated condition. These reports don't add to the seller's score, so check whether the same seller has several.</p>
    {reports.map(report => {
      const listing = listings.find(item => item.id === report.listingId);
      return <article key={report.id} className="review-card" style={{ gridTemplateColumns: "1fr" }} aria-label={`Report about ${listing?.title ?? "a listing"}`}>
        <div className="review-copy">
          <div className="review-title"><h3><Link href={`/listings/${report.listingId}`}>{listing?.title ?? "Listing"}</Link></h3></div>
          <p>{report.note ? `“${report.note}”` : "No note."}</p>
          <p className="field-help">{new Date(report.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })} · seller {listing ? `${listing.ownerName} ` : ""}<code>{report.subjectId}</code></p>
        </div>
      </article>;
    })}
  </section>;
}

/** Risky chat messages flagged by the optional chat monitor. Suggestions only: nothing is hidden or blocked. */
function ChatFlagsSection() {
  const { demo, admin, notify } = useMarketplace();
  const [flags, setFlags] = useState<(ChatFlag & { id: string })[] | null>(null);
  useEffect(() => {
    if (!admin) return;
    if (demo) { setFlags(previewChatFlags.map(flag => ({ ...flag, id: `${flag.conversationId}_${flag.messageId}` }))); return; }
    return onSnapshot(query(collection(getFirebase().db, "chatFlags"), where("status", "==", "open")),
      snapshot => setFlags(snapshot.docs.map(item => ({ id: item.id, ...item.data() }) as ChatFlag & { id: string })), () => setFlags([]));
  }, [demo, admin]);
  async function close(id: string, status: "dismissed" | "handled") {
    try {
      if (demo) setFlags(current => current?.filter(flag => flag.id !== id) ?? null);
      else await updateDoc(doc(getFirebase().db, "chatFlags", id), { status });
    } catch (error) { notify((error as Error).message); }
  }
  const open = flags?.filter(flag => flag.status === "open") ?? [];
  if (!flags || (!open.length && demo)) return null;
  return <section className="review-section" aria-labelledby="chat-flags-heading"><h2 id="chat-flags-heading">Risky messages ({open.length})</h2>
    {open.length === 0 ? <p className="info-note">No risky messages right now.</p> : open.map(flag => <article key={flag.id} className="review-card trust-card" aria-label={`Flagged message in ${flag.conversationId}`}>
      <div className="trust-score"><strong className="trust-severity">{flag.severity}</strong></div>
      <div className="review-copy">
        <div className="review-title"><h3>{chatFlagLabels[flag.category]}</h3>{flag.demo && <span className="review-badge">Simulated</span>}</div>
        <p>“{flag.text}”</p>
        <p className="field-help">{flag.explanation} · conversation <code>{flag.conversationId}</code></p>
        <div className="review-actions"><button className="button" onClick={() => void close(flag.id, "handled")}>Handled</button><button className="button" onClick={() => void close(flag.id, "dismissed")}>Not a problem</button></div>
      </div>
    </article>)}
  </section>;
}

/** Lets a moderator exempt one student from the bot check on verification emails (README "Bot check"). */
function BotCheckSection() {
  const { user } = useMarketplace();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  async function allow(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setStatus(""); setError("");
    try {
      const headers = { Authorization: `Bearer ${await user!.getIdToken()}`, "Content-Type": "application/json" };
      const response = await fetch("/api/admin/bot-check-bypass", { method: "POST", headers, body: JSON.stringify({ email }) })
        .catch(() => { throw new Error("Unable to connect. Check your internet connection and try again."); });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "We couldn’t allow this student. Please try again.");
      setStatus(`${email.trim()} can skip the bot check for 24 hours. Ask them to refresh the page.`);
      setEmail("");
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="review-section" aria-labelledby="bot-check-heading"><h2 id="bot-check-heading">Help a student the bot check refused</h2>
    <p className="field-help">Only do this if you know they’re a real student. They still have to open the link in their email, and the email limits still apply. We record who allowed whom.</p>
    <form className="auth-form" onSubmit={allow}>
      <label className="form-field">Student’s UC Davis email<input type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="student@ucdavis.edu" /></label>
      {error && <div role="alert" className="inline-error">{error}</div>}
      <p role="status">{status}</p>
      <div className="review-actions"><button className="button primary" type="submit" disabled={busy}>{busy ? "Please wait…" : "Allow for 24 hours"}</button></div>
    </form>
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
      <AiConditionReportsSection />
      <ChatFlagsSection />
      {!demo && botCheckEnabled && <BotCheckSection />}
    </>}</AccessGate>
  </div></Shell>;
}
