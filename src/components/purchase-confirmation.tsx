"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import type { Timestamp } from "firebase/firestore";
import { noResponseWindowPassed } from "@/lib/purchase-confirmation";
import { failedMeetupReasons, type Conversation, type FailedMeetupReason, type MeetupResolution, type PurchaseAction } from "@/lib/domain";

export interface PurchaseConfirmationProps {
  conversation: Conversation;
  currentUserId: string;
  /** Use false only when no payment was agreed (for example, free furniture). */
  paymentRequired?: boolean;
  /** Parent owns persistence/subscriptions; never pass the old transitionRequest. */
  onAction: (action: PurchaseAction) => Promise<void>;
  disabled?: boolean;
}

export function PurchaseConfirmation(props: PurchaseConfirmationProps) {
  // Reset local form/error state when switching conversations in an inbox.
  return <PurchaseConfirmationForm key={props.conversation.id} {...props} />;
}

function PurchaseConfirmationForm({ conversation, currentUserId, paymentRequired = true, onAction, disabled = false }: PurchaseConfirmationProps) {
  const headingId = useId();
  const helpId = useId();
  const [furnitureConfirmed, setFurnitureConfirmed] = useState(false);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [reason, setReason] = useState<FailedMeetupReason | "">("");
  const [confirmingReport, setConfirmingReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const submitting = useRef(false);
  const buyer = currentUserId === conversation.buyerId;
  const participant = Boolean(currentUserId) && conversation.buyerId !== conversation.sellerId
    && (buyer || currentUserId === conversation.sellerId) && conversation.participantIds.includes(currentUserId);
  const ownConfirmed = buyer ? conversation.buyerConfirmedAt : conversation.sellerConfirmedAt;
  const issue = conversation.failedMeetup;
  const paused = Boolean(issue && !issue.resolvedAt);
  const anyConfirmed = Boolean(conversation.buyerConfirmedAt || conversation.sellerConfirmedAt);
  const locked = disabled || busy;
  const ownVote = issue ? (buyer ? issue.buyerResolution : issue.sellerResolution) : null;
  const otherVote = issue ? (buyer ? issue.sellerResolution : issue.buyerResolution) : null;
  const canReleaseAlone = paused && !anyConfirmed && otherVote == null && issue != null && noResponseWindowPassed(issue);

  async function act(action: PurchaseAction) {
    if (disabled || submitting.current) return;
    submitting.current = true;
    setConfirmingReport(false);
    setBusy(true); setError(""); setFeedback("");
    try {
      await onAction(action);
      setFurnitureConfirmed(false); setPaymentConfirmed(false);
      setFeedback(action.type === "confirm" ? "Your confirmation was saved. Completion requires both students."
        : action.type === "report-failed-meetup" ? "Meetup issue saved. Completion is paused."
        : canReleaseAlone && action.type === "resolve-failed-meetup" && action.resolution === "cancel" ? "Reservation released."
        : "Your choice was saved. Both students must agree to the same resolution.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save. Check your connection and try again.");
    } finally { submitting.current = false; setBusy(false); }
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (furnitureConfirmed && (!paymentRequired || paymentConfirmed)) void act({ type: "confirm" });
  }

  if (!participant) return null;
  if (!["accepted", "completed", "cancelled"].includes(conversation.requestStatus)) return null;
  // A request cancelled before it was accepted never had an exchange to confirm.
  if (conversation.requestStatus === "cancelled" && !issue && !anyConfirmed) return null;
  const otherName = buyer ? conversation.sellerName : conversation.buyerName;
  // Says what the report does: a no-show (and a seller's unpaid report) reaches moderators; every reason pauses completion.
  const reportEffect = reason === "no-show" ? `This tells moderators ${otherName} didn’t show up, and pauses completion.`
    : reason === "payment-unresolved" && !buyer ? `This tells moderators ${otherName}’s payment wasn’t completed, and pauses completion.`
    : "This pauses completion until you both choose to resume or cancel.";

  return <section className="request-panel purchase-confirmation space-y-4" aria-labelledby={headingId} aria-busy={busy}>
    <h3 id={headingId}>Confirm your in-person exchange</h3>
    <p id={helpId}>Confirm only after the furniture has been handed over and any agreed payment is complete.
      Payments happen directly between students and are not processed or verified by this app.</p>
    <ul className="space-y-2" aria-label="Exchange confirmations" aria-live="polite">
      <li>Buyer: {conversation.buyerConfirmedAt ? "Furniture received and agreed payment completed." : "Awaiting confirmation."}</li>
      <li>Seller: {conversation.sellerConfirmedAt ? "Furniture handed over and agreed payment received." : "Awaiting confirmation."}</li>
    </ul>

    {conversation.requestStatus === "completed" ? <p role="status">
      {conversation.buyerConfirmedAt && conversation.sellerConfirmedAt
        ? "Both students confirmed. This furniture is marked as sold."
        : "This exchange was completed using the previous confirmation flow."}
      {conversation.completedAt && <> Completed <CompletionTime value={conversation.completedAt} />.</>}
    </p> : conversation.requestStatus === "cancelled" ? <p role="status">
      {issue?.resolution === "cancel" ? (issue.buyerResolution === "cancel" && issue.sellerResolution === "cancel"
        ? "Both students agreed to cancel. The furniture is available again."
        : "Cancelled after the other student didn’t respond for 3 days. The furniture is available again.") : "This request was cancelled."}
      {conversation.cancelledAt && <> Cancelled <CompletionTime value={conversation.cancelledAt} />.</>}
    </p> : paused && issue ? <div className="space-y-4">
      <p role="status"><strong>Completion paused:</strong> {failedMeetupReasons[issue.reason]}</p>
      <p>Discuss a new campus meetup or resolve the issue in chat, then both choose to resume.
        Existing confirmations are retained. The furniture stays reserved until you agree.</p>
      <ul className="space-y-2" aria-label="Meetup resolution choices" aria-live="polite">
        <li>Buyer: {resolutionLabel(issue.buyerResolution)}</li>
        <li>Seller: {resolutionLabel(issue.sellerResolution)}</li>
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button primary whitespace-normal" disabled={locked || (buyer ? issue.buyerResolution : issue.sellerResolution) === "resume"}
          onClick={() => void act({ type: "resolve-failed-meetup", resolution: "resume" })}>Agree to resume exchange</button>
        <button type="button" className="button whitespace-normal" disabled={locked || anyConfirmed || (ownVote === "cancel" && !canReleaseAlone)}
          onClick={() => void act({ type: "resolve-failed-meetup", resolution: "cancel" })}>{canReleaseAlone ? `Cancel now: the ${buyer ? "seller" : "buyer"} hasn’t responded in 3 days` : "Agree to cancel and release reservation"}</button>
      </div>
      {!anyConfirmed && otherVote == null && !canReleaseAlone && <p>If the {buyer ? "seller" : "buyer"} doesn’t respond within 3 days of the report, you can cancel on your own and the furniture is relisted.</p>}
      {anyConfirmed && <p>Someone has already confirmed the exchange. Cancellation and relisting are unavailable here.
        If you cannot resolve the issue together, use the app’s reporting tools to request moderator review.</p>}
    </div> : <div className="space-y-4">
      {issue?.resolution === "resume" && <p>Both students agreed to resume after the meetup issue.</p>}
      {ownConfirmed ? <p role="status">You have confirmed. Waiting for the {buyer ? "seller" : "buyer"} to confirm.</p>
        : <form className="space-y-4" onSubmit={confirm} aria-describedby={helpId}>
          <fieldset className="space-y-2" disabled={locked}>
            <legend>Your confirmation as the {buyer ? "buyer" : "seller"}</legend>
            <label className="flex min-h-11 items-center gap-3 py-2">
              <input type="checkbox" required checked={furnitureConfirmed} onChange={event => setFurnitureConfirmed(event.target.checked)} />
              <span>{buyer ? "I received the furniture in person." : "I handed the furniture to the buyer in person."}</span>
            </label>
            {paymentRequired ? <label className="flex min-h-11 items-center gap-3 py-2">
              <input type="checkbox" required checked={paymentConfirmed} onChange={event => setPaymentConfirmed(event.target.checked)} />
              <span>{buyer ? "I made the agreed payment directly to the seller." : "I received the agreed payment directly from the buyer."}</span>
            </label> : <p>No payment was agreed for this exchange.</p>}
          </fieldset>
          <button type="submit" className="button primary whitespace-normal" disabled={locked || !furnitureConfirmed || (paymentRequired && !paymentConfirmed)}>
            {busy ? "Saving…" : "Confirm my part of the exchange"}
          </button>
        </form>}
      <form className="space-y-4 border-t border-border pt-4" onSubmit={event => { event.preventDefault(); if (reason) setConfirmingReport(true); }}>
        <label className="form-field">Did the meetup fail?
          <select value={reason} required disabled={locked} onChange={event => { setReason(event.target.value as FailedMeetupReason | ""); setConfirmingReport(false); }}>
            <option value="" disabled>Choose what happened</option>
            {Object.entries(failedMeetupReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {confirmingReport && reason ? <div className="inline-confirm" role="group" aria-label="Confirm failed meetup report">
          <p>{reportEffect}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button danger whitespace-normal" disabled={locked} onClick={() => void act({ type: "report-failed-meetup", reason })}>Yes, report it</button>
            <button type="button" className="button whitespace-normal" disabled={locked} onClick={() => setConfirmingReport(false)}>Keep</button>
          </div>
        </div> : <button type="submit" className="button whitespace-normal" disabled={locked}>Report failed meetup</button>}
      </form>
    </div>}
    {disabled && <p>Exchange actions are currently unavailable.</p>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    <p role="status" aria-live="polite">{feedback}</p>
  </section>;
}

function resolutionLabel(resolution: MeetupResolution | null) {
  return resolution === "resume" ? "Agrees to resume." : resolution === "cancel" ? "Agrees to cancel." : "Has not chosen yet.";
}

function CompletionTime({ value }: { value: Timestamp }) {
  const date = value.toDate();
  return <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles",
  }).format(date)} Pacific time</time>;
}
