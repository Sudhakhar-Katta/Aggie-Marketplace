"use client";
import { useState } from "react";
import Link from "next/link";
import { priceLabel } from "@/lib/domain";
import { authError, saveError } from "@/lib/auth-client";
import { DEFAULT_NAME, useMarketplace } from "./marketplace-provider";
import { FurniturePhoto, Shell } from "./ui";

/** The same address the privacy policy and terms give for questions and data requests. */
const CONTACT = "ucdavisaggiemarketplace@gmail.com";

/** Change the first name other students see. It's never taken from Google. */
function NameForm() {
  const { displayName, saveDisplayName, notify } = useMarketplace();
  const [name, setName] = useState(displayName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <form className="auth-form profile-name" onSubmit={async event => {
    event.preventDefault(); setError(""); setBusy(true);
    try { await saveDisplayName(name); notify("Name saved. New listings and messages will use it."); }
    catch (e) { setError(saveError(e)); }
    finally { setBusy(false); }
  }}>
    <label className="form-field">Your first name<input maxLength={40} autoComplete="given-name" value={name} onChange={event => setName(event.target.value)} placeholder={DEFAULT_NAME} /></label>
    {error && <div role="alert" className="inline-error">{error}</div>}
    <div><button className="button" type="submit" disabled={busy || !name.trim() || name.trim() === displayName}>{busy ? "Saving…" : "Save"}</button></div>
  </form>;
}

const statusLabel = { available: "Available", reserved: "Reserved", sold: "Sold" } as const;

export function ProfilePage() {
  const { demo, user, member, displayName, uid, admin, listings, blocked, block, logOut, notify } = useMarketplace();
  const [error, setError] = useState("");
  const own = listings.filter(item => item.ownerId === uid);
  const signOut = <button className="button" onClick={() => logOut().catch(error => setError(authError(error)))}>Sign out</button>;
  const deletion = `mailto:${CONTACT}?subject=${encodeURIComponent("Account deletion request")}&body=${encodeURIComponent(`Please delete my Aggie Marketplace account.\nAccount ID: ${uid}`)}`;
  return <Shell><div className="page-container narrow-page"><header className="page-heading"><h1>{member && displayName ? displayName : "Profile"}</h1></header>
    {error && <div role="alert" className="inline-error">{error}</div>}
    {!member && !demo ? <section className="profile-panel">{user ? <>
      <p>This browser has an older kind of sign-in that no longer works here. Sign out, then continue with your UC Davis Google account.</p>
      <p>{signOut}</p>
      <p><Link className="button primary" href="/login?next=/profile">Continue with UC Davis Google</Link></p>
    </> : <>
      <p>Sign in with your UC Davis Google account. There&rsquo;s no separate password.</p>
      <p><Link className="button primary" href="/login?next=/profile">Sign in</Link></p>
      <p className="field-help">New here? <Link className="text-link" href="/welcome">Get started</Link></p>
    </>}</section> : <>
      <section className="own-listings"><div className="browse-heading"><h2>Your listings</h2><Link className="text-link" href="/sell">List an item</Link></div>{own.length ? own.map(listing => <article className="own-listing-row" key={listing.id}><FurniturePhoto src={listing.imageUrls[0]} title={listing.title} /><div><h3><Link href={`/listings/${listing.id}`}>{listing.title}</Link></h3><p>{priceLabel(listing.price)} · {statusLabel[listing.status]}{listing.hidden ? " · Hidden for review" : ""}</p></div>{listing.status !== "sold" && <Link className="button" href={`/sell?edit=${listing.id}`} aria-label={`Edit ${listing.title}`}>Edit</Link>}</article>) : <p className="info-note">Nothing listed yet.</p>}</section>
      <section className="profile-panel">
        {member ? <NameForm /> : <p className="field-help">Sign-in is off in this preview, so changes stay in this browser.</p>}
        <ul className="profile-links">
          <li><Link className="text-link" href="/welcome?edit=1">Edit your setup</Link></li>
          {admin && <li><Link className="text-link" href="/admin">Moderation</Link></li>}
          <li><Link className="text-link" href="/guidelines">Guidelines and help</Link></li>
          {member && <li><a className="text-link" href={deletion}>Delete my account</a></li>}
        </ul>
        {member && <div className="profile-signout">{signOut}<p className="field-help">Account ID: <code className="account-id">{uid}</code></p></div>}
      </section>
      {blocked.length > 0 && <section className="own-listings"><h2>Blocked students</h2>{blocked.map(otherId => <div key={otherId} className="own-listing-row"><p>Blocked student</p><button className="button" onClick={() => block(otherId).catch(error => notify(error.message))}>Unblock</button></div>)}</section>}
    </>}
  </div></Shell>;
}
