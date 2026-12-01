"use client";
import { useState } from "react";
import Link from "next/link";
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, updateProfile } from "firebase/auth";
import { getFirebase } from "@/lib/firebase";
import { isUcDavisEmail, priceLabel } from "@/lib/domain";
import { authError } from "@/lib/auth-client";
import { CheckInbox } from "./check-inbox";
import { useMarketplace } from "./marketplace-provider";
import { FurniturePhoto, Icon, Shell } from "./ui";

export function ProfilePage() {
  const { demo, user, member, unverified, uid, admin, listings, blocked, block, logOut, notify } = useMarketplace();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const own = listings.filter(item => item.ownerId === uid);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (!isUcDavisEmail(email)) { setError("Use your @ucdavis.edu email address."); return; }
    if (mode === "signup" && password.length < 12) { setError("Use at least 12 characters for your password."); return; }
    setBusy(true);
    try {
      const { auth } = getFirebase();
      if (mode === "signup") {
        const credential = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
        await updateProfile(credential.user, { displayName: name.trim() });
      } else await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      setPassword("");
    } catch (error) { setError(authError(error)); }
    finally { setBusy(false); }
  }
  return <Shell><div className="page-container"><header className="page-heading"><span className="eyebrow">YOUR CORNER OF THE COMMUNITY</span><h1>{member ? `Welcome, ${user?.displayName || "Aggie"}.` : "A place for every Aggie."}</h1><p>Make yourself at home. Keep your community close.</p></header><div className="profile-layout"><section className="profile-panel"><h2>{demo ? "Explore the local preview" : member ? "Your student account" : unverified ? "One more step: verify your email" : user ? "Use your UC Davis email" : "Join your student community"}</h2>
    {demo ? <><p>You’re exploring fictional sample listings. Saves, skips, and preview listings stay in this browser. No university account is being simulated or verified.</p><p>Student sign-in is unavailable in this preview. You can explore with sample furniture and local changes.</p><Link href="/browse" className="button primary">Explore furniture<Icon name="arrow" size={18} /></Link><p><Link className="text-link" href="/welcome?edit=1">Edit your setup<Icon name="arrow" size={16} /></Link></p></> : user ? <>
      {unverified ? <CheckInbox key={user.uid} user={user} next="/profile" /> : <p>{user.email}</p>}{!member && !unverified && <p>This marketplace is for @ucdavis.edu accounts. Sign out, then sign in with your UC Davis email.</p>}
      {member && <><p><Icon name="shield" size={18} className="inline" /> University email confirmed. Always use your judgment when meeting or paying other students.</p><p><Link className="text-link" href="/welcome?edit=1">Edit your setup<Icon name="arrow" size={16} /></Link></p></>}
      <button className="text-button" onClick={() => logOut().catch(error => setError(authError(error)))}>Sign out</button>
    </> : <><div className="tab-row"><button className={`chip ${mode === "signin" ? "selected" : ""}`} aria-pressed={mode === "signin"} onClick={() => { setMode("signin"); setError(""); }}>Sign in</button><button className={`chip ${mode === "signup" ? "selected" : ""}`} aria-pressed={mode === "signup"} onClick={() => { setMode("signup"); setError(""); }}>Create account</button></div><form className="auth-form" onSubmit={submit}>{mode === "signup" && <label className="form-field">First name or display name<input required maxLength={40} autoComplete="nickname" value={name} onChange={event => setName(event.target.value)} /><small>Visible on your listings. Keep personal details private.</small></label>}<label className="form-field">UC Davis email<input type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@ucdavis.edu" /></label><label className="form-field">Password<input type="password" required minLength={mode === "signup" ? 12 : 1} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={event => setPassword(event.target.value)} />{mode === "signup" && <small>Use at least 12 characters.</small>}</label><button className="button primary" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create student account" : "Sign in"}<Icon name="arrow" size={18} /></button><button className="text-button" type="button" onClick={() => {
        if (!isUcDavisEmail(email)) { setError("Enter your UC Davis email above first."); return; }
        sendPasswordResetEmail(getFirebase().auth, email.trim().toLowerCase()).then(() => notify("If that account exists, a password reset email is on its way.")).catch(error => setError(authError(error)));
      }}>Forgot your password?</button></form></>}
    {error && <div role="alert" className="inline-error">{error}</div>}
    </section><section id="safety" className="profile-panel"><h2>A little care goes a long way.</h2><p>A UC Davis email helps keep this a student community. It does not guarantee anyone’s safety.</p><ul className="safety-list"><li>Show a general pickup area, never your exact address in a listing.</li><li>Meet in a public place where practical, and bring a friend for pickup.</li><li>Inspect the furniture and agree on payment before completing a transaction.</li><li>External payments are not verified or protected by this platform.</li><li>Report concerning listings and block unwanted contact.</li></ul></section></div>
    {admin && <section className="own-listings"><div className="browse-heading"><h2>Moderation</h2><Link className="text-link" href="/admin">Review reported listings<Icon name="arrow" size={18} /></Link></div></section>}
    {(demo || member) && <section className="own-listings"><div className="browse-heading"><h2>Your listings</h2><Link className="text-link" href="/sell">List an item<Icon name="plus" size={18} /></Link></div>{own.length ? own.map(listing => <article className="own-listing-row" key={listing.id}><FurniturePhoto src={listing.imageUrls[0]} title={listing.title} /><div><h3><Link href={`/listings/${listing.id}`}>{listing.title}</Link></h3><p>{priceLabel(listing.price)} · {listing.status}{listing.hidden ? " · hidden for review" : ""}</p></div><Link className="button" href={`/sell?edit=${listing.id}`}>Edit</Link></article>) : <p className="info-note">A good piece deserves another chapter. Your listings will appear here.</p>}</section>}
    {blocked.length > 0 && <section className="own-listings"><h2>Blocked students</h2>{blocked.map(otherId => <div key={otherId} className="own-listing-row"><p>Blocked student</p><button className="button" onClick={() => block(otherId).catch(error => notify(error.message))}>Unblock</button></div>)}</section>}
  </div></Shell>;
}
