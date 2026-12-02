// DRAFT: Tony and Satya must approve this text before it is deployed. Not reviewed by anyone with legal or campus-policy experience.
import type { Metadata } from "next";
import Link from "next/link";
import { Shell } from "@/components/ui";

// Placeholder: Tony will create a shared inbox and replace this address.
const CONTACT = "CONTACT_EMAIL_PLACEHOLDER@example.com";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Aggie Furniture Plus saves, who can see it, and where it goes.",
};

export default function PrivacyPage() {
  return <Shell><div className="page-container narrow-page">
    <header className="page-heading"><span className="eyebrow">YOUR DATA, PLAINLY</span><h1>Privacy policy</h1><p>What Aggie Furniture Plus saves, who can see it, and where it goes.</p></header>
    <p className="info-note">Draft, last updated December 2, 2026. This text has not been reviewed by a lawyer or by UC Davis.</p>
    <section className="profile-panel">
      <h2>Signing in</h2>
      <p>You sign in with your UC Davis Google account. Google shows the sign-in button and sends you to UC Davis to sign in, so Google’s and UC Davis’s own policies cover that step. We never see your password.</p>
      <p>Our server checks Google’s signed proof that you control a verified @ucdavis.edu account in UC Davis’s Google Workspace. It then keeps one private record linking your Google account ID to a random Aggie Furniture Plus account ID, with the UC Davis email Google last confirmed and the date the link was made. Only our server can read it.</p>
      <p>We don’t save your name or photo from Google. You type a first name, and other students see it on your listings and messages (if there isn’t one, we show “Aggie student”). That first name is also kept in your Firebase sign-in account. Firebase Authentication also keeps your account ID, when the account was created and last signed in, and whether it’s disabled.</p>
      <p>When you sign in, our server’s log records your Aggie Furniture Plus account ID (not your email or your Google account ID). Like most websites, the site runs on Google’s hosting, which keeps request logs that include IP addresses. We haven’t set our own retention period for those logs.</p>

      <h2>What we save</h2>
      <ul className="safety-list">
        <li><strong>Listings:</strong> title, description, price, category, condition, general pickup area, dimensions, up to four photos, status, and your first name and account ID.</li>
        <li><strong>Messages and requests:</strong> each message’s text and time, both first names, read times, the request status, pickup confirmations, and any failed-meetup report and how it was resolved.</li>
        <li><strong>Your setup:</strong> whether you’re buying or selling, move timing, categories, budget, pickup area, lowest condition, when you accepted the guidelines, and your setup progress.</li>
        <li><strong>Saved, skipped and blocked:</strong> the furniture you saved or skipped and the students you blocked.</li>
        <li><strong>Discover:</strong> each comparison you answer (the two listings, your choice, a numeric summary of each listing, the time), the filters you used, and the preference numbers learned from your answers.</li>
        <li><strong>Reports and feedback:</strong> listing reports (your reason), and after a meetup, whether you felt safe, the condition you received or a higher price you were asked for, and reports about a student (reason and optional note).</li>
        <li><strong>AI estimates (only if AI features are on):</strong> if you use an AI condition estimate on a listing, the listing is marked “AI estimate” for everyone who sees it, and we keep a record of the listing, your account ID, the estimated condition and the time.</li>
        <li><strong>AI use counts:</strong> how many AI requests each account made each day, so we can enforce daily limits.</li>
      </ul>

      <h2>Who can see it</h2>
      <ul className="safety-list">
        <li><strong>Signed-in students</strong> see listings that aren’t hidden, with their photos and the seller’s first name. Photos are stored behind a private link; anyone who has that link can open the photo.</li>
        <li><strong>The student you’re talking with</strong> sees your messages, your first name and the state of the request.</li>
        <li><strong>Only you</strong> can see your setup, your saved, skipped and blocked lists, and your Discover data.</li>
        <li><strong>Moderators</strong> (students the site’s owners have made moderators) see listing reports, hidden listings, trust scores, Claude’s findings and flagged messages, which can quote your chats. They can’t open your conversations in the app.</li>
        <li><strong>The people who run the site</strong> have administrator access to the Firebase project and can see everything stored there, for example to look into a report or handle a deletion request.</li>
      </ul>
      <p>We don’t sell your data, show ads, or use analytics or tracking scripts.</p>

      <h2>Trust and safety review</h2>
      <p>When an exchange is completed or a meetup fails, and when you send meetup feedback or report a student, our server records a trust event about the other student, along with their first name and when their account was created. A rules-based tool turns those events into a score from 0 to 100 with plain reasons.</p>
      <p>When moderators run this tool, students whose score is high enough are reviewed by Claude, an AI model from Anthropic, through Anthropic’s API. It sends the score and reasons, account age, reports against the student (reason and note), up to 20 of their conversations (listing title, condition and whether it was an AI estimate, price, description, outcome and the messages, up to an overall size limit) and up to four listing photos by link. Names and emails aren’t sent: the student is called “THEM” and everyone else “OTHER”, but anything typed in a message or note is sent as written. Moderators can also turn on a chat check: while it runs, every new chat message is sent to Claude with the listing title and up to 40 recent messages from the same conversation (labeled buyer and seller), and Claude flags risky ones. Anthropic’s own policies apply to what it receives.</p>
      <p>Claude only suggests: no action, a closer look, or a warning. A moderator reads each finding and decides. The tool never restricts anyone on its own. Separately, a listing reported by three different students is hidden automatically until a moderator reviews it.</p>

      <h2>AI features</h2>
      <p>These features are off unless the site’s owners turn them on. When they’re on, the form says so where you use them, and what you send goes to Claude, an AI model from Anthropic, through Anthropic’s API. Anthropic’s own policies apply to what it receives.</p>
      <ul className="safety-list">
        <li><strong>Listing suggestions and condition estimates:</strong> when you tap “Suggest details” or “Get AI estimate”, or publish while the photo check is on, your listing’s photos (up to four) are sent to Claude.</li>
        <li><strong>Price guide:</strong> when you ask for a price guide, your listing’s title and description, and the first photo if that option is on, are sent to Claude in two requests.</li>
      </ul>
      <p>A condition marked “AI estimate” is also included when a trust review looks at that listing.</p>

      <h2>Where it’s stored</h2>
      <p>On Google’s Firebase and Google Cloud: Firebase Authentication, Cloud Firestore, Cloud Storage for photos, and Firebase App Hosting for the site.</p>

      <h2>Your browser</h2>
      <p>Firebase keeps you signed in using your browser’s storage, and we use it to remember small things, like whether we’ve already sent you to finish your setup. We don’t use advertising or tracking cookies. In the local preview (when the site isn’t connected to Firebase), everything stays in your browser.</p>

      <h2>How long we keep it</h2>
      <p>There’s no automatic deletion schedule yet: data stays until we delete it. Removing a listing marks it sold and keeps it and its photos, and messages can’t be deleted in the app.</p>
      <p>To ask for a copy of your data, a correction or deletion, email us. Deleting your account may not remove the private Google sign-in record described above, because that record is how the same Google account keeps the same Aggie Furniture Plus account.</p>

      <h2>Changes and contact</h2>
      <p>If this policy changes, we’ll update this page and the date above.</p>
      <p><a className="text-link" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
      <p><Link className="text-link" href="/terms">Read the terms of use</Link></p>
    </section>
  </div></Shell>;
}
