// DRAFT: Tony and Satya must approve this text before it is deployed. Not reviewed by anyone with legal or campus-policy experience.
import type { Metadata } from "next";
import Link from "next/link";
import { Shell } from "@/components/ui";

// Placeholder: Tony will create a shared inbox and replace this address.
const CONTACT = "CONTACT_EMAIL_PLACEHOLDER@example.com";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The ground rules for buying and selling furniture on Aggie Furniture Plus.",
};

export default function TermsPage() {
  return <Shell><div className="page-container narrow-page">
    <header className="page-heading"><span className="eyebrow">THE GROUND RULES</span><h1>Terms of use</h1><p>Be honest, be kind, and meet safely. By using Aggie Furniture Plus, you agree to these terms.</p></header>
    <p className="info-note">Draft, last updated December 1, 2026. This text has not been reviewed by a lawyer or by UC Davis.</p>
    <section className="profile-panel">
      <h2>Who can use it</h2>
      <p>Anyone who signs in with a UC Davis Google account (an @ucdavis.edu address in UC Davis’s Google Workspace). Signing in shows you control that account. It doesn’t confirm you’re currently enrolled, and we can’t vouch for anyone you meet here. Keep your account to yourself; you’re responsible for what happens on it.</p>

      <h2>How it works</h2>
      <p>Students list secondhand furniture and arrange an in-person pickup around Davis. There’s no shipping or delivery, and messages asking for it are blocked. We aren’t part of any sale: buyers and sellers pay each other directly, and the site doesn’t handle, hold, verify or protect payments, or inspect furniture.</p>

      <h2>Community guidelines</h2>
      <ul className="safety-list">
        <li>Share a general pickup area, never your exact address.</li>
        <li>Meet in a public place where practical, and bring a friend for pickup.</li>
        <li>Pickup only — there’s no shipping or delivery on Aggie Furniture Plus.</li>
        <li>Inspect the furniture and agree on payment before you hand anything over.</li>
        <li>Report or block anything that feels off.</li>
      </ul>

      <h2>Not allowed</h2>
      <ul className="safety-list">
        <li>Scams, fake or reversed payments, or asking anyone for passwords, codes, ID numbers or bank logins.</li>
        <li>Agreeing to meet and not showing up.</li>
        <li>Overstating an item’s condition or misdescribing it, or listing furniture you can’t hand over.</li>
        <li>Asking for more than the agreed price at pickup.</li>
        <li>Harassment, threats, pressure, or anything that makes someone feel unsafe.</li>
        <li>Sharing someone else’s personal information without their permission.</li>
        <li>Asking for or offering shipping, mailing or delivery.</li>
      </ul>

      <h2>Reports and moderation</h2>
      <p>You can report a listing or a student and block anyone. A listing reported by three different students is hidden automatically until a moderator reviews it. Moderators can hide, restore or take down listings and hide all of a seller’s listings, and the site’s owners can stop an account from signing in.</p>
      <p>Completed exchanges, failed meetups, feedback and reports feed a trust score. When moderators run the trust review, Claude, an AI model from Anthropic, reads a flagged student’s reports, chats and listings and suggests no action, a closer look, or a warning. A person always makes the decision. The privacy policy, linked below, explains what is sent.</p>
      <p>We may remove listings or stop accounts that break these terms.</p>

      <h2>Your content</h2>
      <p>You’re responsible for what you post. You let us show your listings, first name and messages to the students they’re meant for, and use them to run the site and keep it safe, including the trust review above.</p>

      <h2>No guarantees</h2>
      <p>Aggie Furniture Plus is provided as is. We don’t check listings, people or payments, and we can’t promise the site will always work. You use it and meet people at your own risk. To the extent the law allows, we aren’t responsible for disputes, losses or injuries that come from a listing, a meetup or a payment.</p>

      <h2>Changes and contact</h2>
      <p>We may update these terms. We’ll change the date above when we do, and using the site after that means you accept the new version.</p>
      <p><a className="text-link" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
      <p><Link className="text-link" href="/privacy">Read the privacy policy</Link></p>
    </section>
  </div></Shell>;
}
