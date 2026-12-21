"use client";

import { useId, useState, type FormEvent } from "react";
import { priceLabel, type Conversation, type Listing } from "@/lib/domain";
import { userReportReasons, type UserReportReason } from "@/lib/trust";
import { receivedConditions, type ReceivedCondition, type TrustEventInput } from "@/lib/trust-events";

interface Props {
  conversation: Conversation;
  listing?: Listing;
  currentUserId: string;
  onSubmit: (input: TrustEventInput) => Promise<void>;
}

/** Post-meetup questions and "report this student". Answers go to the trust agent; moderators decide. */
export function TrustFeedback(props: Props) {
  return <TrustFeedbackForm key={props.conversation.id} {...props} />;
}

function TrustFeedbackForm({ conversation, listing, currentUserId, onSubmit }: Props) {
  const headingId = useId();
  const buyer = currentUserId === conversation.buyerId;
  const other = buyer ? "seller" : "buyer";
  const met = conversation.requestStatus === "completed" || Boolean(conversation.failedMeetup && conversation.failedMeetup.reason !== "no-show");
  const [feltSafe, setFeltSafe] = useState<"" | "yes" | "no">("");
  const [received, setReceived] = useState<ReceivedCondition | "">("");
  const [priceChanged, setPriceChanged] = useState(false);
  const [demanded, setDemanded] = useState("");
  const [reason, setReason] = useState<UserReportReason | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ feedback?: boolean; report?: boolean }>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  // Reporting works from the first message: /api/trust/events accepts a report on any conversation the caller is in.
  if (!conversation.participantIds.includes(currentUserId)) return null;

  async function send(input: TrustEventInput, key: "feedback" | "report", done: string) {
    setBusy(true); setError(""); setMessage("");
    try { await onSubmit(input); setSent(current => ({ ...current, [key]: true })); setMessage(done); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save right now."); }
    finally { setBusy(false); }
  }
  function submitFeedback(event: FormEvent) {
    event.preventDefault();
    if (!feltSafe) return;
    const price = Number(demanded);
    void send({ kind: "feedback", feltSafe: feltSafe === "yes",
      ...(buyer && received ? { receivedCondition: received } : {}),
      ...(buyer && priceChanged && demanded ? { demandedPrice: price } : {}) }, "feedback", "Thanks. This helps keep pickups safe.");
  }
  function submitReport(event: FormEvent) {
    event.preventDefault();
    if (!reason) return;
    void send({ kind: "report", reason, note }, "report", "Report sent. A moderator will look at it.");
  }

  return <section className="request-panel trust-feedback space-y-4" aria-labelledby={headingId} aria-busy={busy}>
    <h3 id={headingId}>{met ? "How did the meetup go?" : "Something wrong?"}</h3>
    {met && !sent.feedback && <form className="space-y-4" onSubmit={submitFeedback}>
      {buyer && <label className="form-field">What condition was it actually in?{listing ? ` (listed as ${listing.condition})` : ""}
        <select value={received} disabled={busy} onChange={event => setReceived(event.target.value as ReceivedCondition | "")}>
          <option value="">Skip</option>
          {receivedConditions.map(condition => <option key={condition} value={condition}>{condition}</option>)}
        </select>
      </label>}
      {buyer && <fieldset className="space-y-2" disabled={busy}>
        <legend>Did the seller ask for more than the agreed price at pickup?</legend>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={priceChanged} onChange={event => setPriceChanged(event.target.checked)} /><span>Yes{listing ? `, more than ${priceLabel(listing.price)}` : ""}</span></label>
        {priceChanged && <label className="form-field">How much did they ask for?
          <input type="number" min={0} max={10000} step="1" inputMode="decimal" required value={demanded} onChange={event => setDemanded(event.target.value)} /></label>}
      </fieldset>}
      <fieldset className="space-y-2" disabled={busy}>
        <legend>Did you feel safe with the {other}?</legend>
        <div className="flex flex-wrap gap-2">
          {(["yes", "no"] as const).map(value => <label key={value} className={`chip ${feltSafe === value ? "selected" : ""}`}>
            <input type="radio" className="sr-only" name={`${headingId}-safe`} value={value} checked={feltSafe === value} onChange={() => setFeltSafe(value)} />{value === "yes" ? "Yes" : "No"}
          </label>)}
        </div>
      </fieldset>
      <button type="submit" className="button" disabled={busy || !feltSafe}>{busy ? "Sending…" : "Send feedback"}</button>
    </form>}
    {!sent.report ? <details className="review-help">
      <summary>Report this {other}</summary>
      <form className="space-y-4" onSubmit={submitReport}>
        <label className="form-field">What happened?
          <select value={reason} required disabled={busy} onChange={event => setReason(event.target.value as UserReportReason | "")}>
            <option value="" disabled>Choose what happened</option>
            {Object.entries(userReportReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="form-field">Details (optional)
          <textarea maxLength={1000} value={note} disabled={busy} onChange={event => setNote(event.target.value)} placeholder="What should a moderator know?" />
        </label>
        <button type="submit" className="button danger" disabled={busy || !reason}>Send report</button>
      </form>
    </details> : null}
    <p className="field-help">Feedback and reports go to student moderators, helped by an automated trust check. Nobody is banned automatically.</p>
    {error && <p className="inline-error" role="alert">{error}</p>}
    <p role="status" aria-live="polite">{message}</p>
  </section>;
}
