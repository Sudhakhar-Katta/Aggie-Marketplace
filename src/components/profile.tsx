"use client";
import { useState } from "react";
import Link from "next/link";
import { priceLabel } from "@/lib/domain";
import { authError } from "@/lib/auth-client";
import { DEFAULT_NAME, useMarketplace } from "./marketplace-provider";
import { FurniturePhoto, Icon, Shell } from "./ui";

/** Change the first name other students see. It's never taken from Google. */
function NameForm() {
  const { displayName, saveDisplayName, notify } = useMarketplace();
  const [name, setName] = useState(displayName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <form className="auth-form" onSubmit={async event => {
    event.preventDefault(); setError(""); setBusy(true);
    try { await saveDisplayName(name); notify("Your name is updated. New listings and messages will use it."); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }}>
    <label className="form-field">First name shown to other students<input maxLength={40} autoComplete="given-name" value={name} onChange={event => setName(event.target.value)} placeholder={DEFAULT_NAME} /><small>{displayName ? "Listings you already posted keep the name they were posted with." : `You appear as “${DEFAULT_NAME}” until you add one.`}</small></label>
    {error && <div role="alert" className="inline-error">{error}</div>}
    <div><button className="button" type="submit" disabled={busy || !name.trim() || name.trim() === displayName}>{busy ? "Please wait…" : "Save name"}</button></div>
  </form>;
}

export function ProfilePage() {
  const { demo, user, member, displayName, uid, admin, listings, blocked, block, logOut, notify } = useMarketplace();
  const [error, setError] = useState("");
  const own = listings.filter(item => item.ownerId === uid);
  const signOut = <button className="text-button" onClick={() => logOut().catch(error => setError(authError(error)))}>Sign out</button>;
  return <Shell><div className="page-container"><header className="page-heading"><span className="eyebrow">YOUR CORNER OF THE COMMUNITY</span><h1>{member ? `Welcome, ${displayName || "Aggie"}.` : "A place for every Aggie."}</h1><p>Make yourself at home. Keep your community close.</p></header><div className="profile-layout"><section className="profile-panel"><h2>{demo ? "Explore the local preview" : member ? "Your student account" : user ? "Sign in again with UC Davis Google" : "Join your student community"}</h2>
    {demo ? <><p>You’re exploring fictional sample listings. Saves, skips, and preview listings stay in this browser. No university account is being simulated or verified.</p><p>Student sign-in is unavailable in this preview. You can explore with sample furniture and local changes.</p><Link href="/browse" className="button primary">Explore furniture<Icon name="arrow" size={18} /></Link><p><Link className="text-link" href="/welcome?edit=1">Edit your setup<Icon name="arrow" size={16} /></Link></p></>
    : member ? <>
      {/* Never show an email here: the sign-in token's email isn't checked and isn't used for anything. */}
      <p><Icon name="shield" size={18} className="inline" /> Signed in with UC Davis Google. Always use your judgment when meeting or paying other students.</p>
      <p>Your account ID: <code className="account-id">{uid}</code></p>
      <p className="field-help">Moderators may ask for this ID if you need help with your account. It isn&rsquo;t your email or your Google ID.</p>
      <NameForm />
      <p><Link className="text-link" href="/welcome?edit=1">Edit your setup<Icon name="arrow" size={16} /></Link></p>
      {signOut}
      <p className="field-help">On a shared computer, also sign out of your UC Davis Google account. Signing out here doesn&rsquo;t sign you out of Google.</p>
    </> : user ? <>
      <p>This browser has an older kind of sign-in that can&rsquo;t be used on Aggie Furniture Plus any more. Sign out, then continue with your UC Davis Google account.</p>
      {signOut}
      <p><Link className="button primary" href="/login?next=/profile">Continue with UC Davis Google<Icon name="arrow" size={18} /></Link></p>
    </> : <>
      <p>Sign in with your UC Davis Google account. There&rsquo;s no separate password for this site.</p>
      <p><Link className="button primary" href="/login?next=/profile">Sign in<Icon name="arrow" size={18} /></Link></p>
      <p className="field-help">New here? <Link className="text-link" href="/welcome">Get started<Icon name="arrow" size={14} /></Link></p>
    </>}
    {error && <div role="alert" className="inline-error">{error}</div>}
    </section><section id="safety" className="profile-panel"><h2>A little care goes a long way.</h2><p>UC Davis Google sign-in helps keep this a student community. It does not guarantee anyone’s safety.</p><ul className="safety-list"><li>Show a general pickup area, never your exact address in a listing.</li><li>Meet in a public place where practical, and bring a friend for pickup.</li><li>Inspect the furniture and agree on payment before completing a transaction.</li><li>External payments are not verified or protected by this platform.</li><li>Report concerning listings and block unwanted contact.</li></ul></section></div>
    {admin && <section className="own-listings"><div className="browse-heading"><h2>Moderation</h2><Link className="text-link" href="/admin">Review reported listings<Icon name="arrow" size={18} /></Link></div></section>}
    {(demo || member) && <section className="own-listings"><div className="browse-heading"><h2>Your listings</h2><Link className="text-link" href="/sell">List an item<Icon name="plus" size={18} /></Link></div>{own.length ? own.map(listing => <article className="own-listing-row" key={listing.id}><FurniturePhoto src={listing.imageUrls[0]} title={listing.title} /><div><h3><Link href={`/listings/${listing.id}`}>{listing.title}</Link></h3><p>{priceLabel(listing.price)} · {listing.status}{listing.hidden ? " · hidden for review" : ""}</p></div><Link className="button" href={`/sell?edit=${listing.id}`}>Edit</Link></article>) : <p className="info-note">A good piece deserves another chapter. Your listings will appear here.</p>}</section>}
    {blocked.length > 0 && <section className="own-listings"><h2>Blocked students</h2>{blocked.map(otherId => <div key={otherId} className="own-listing-row"><p>Blocked student</p><button className="button" onClick={() => block(otherId).catch(error => notify(error.message))}>Unblock</button></div>)}</section>}
  </div></Shell>;
}
