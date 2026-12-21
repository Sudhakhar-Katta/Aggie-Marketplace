"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useMarketplace } from "./marketplace-provider";
import type { Listing } from "@/lib/domain";
import { AI_CONDITION_NOTE, priceLabel } from "@/lib/domain";
import { leadPhoto } from "@/lib/photos";

/**
 * Line icons, kept for the few places where a glyph carries meaning on its own (close, search, send).
 * DESIGN.md: no decorative icons next to words, no icon circles.
 */
export type IconName = "sofa" | "search" | "heart" | "bookmark" | "sparkles" | "message" | "user" | "plus" | "arrow" | "close" | "pin" | "check" | "filter" | "shield" | "leaf" | "chevron" | "send" | "box" | "home";
export function Icon({ name, size = 22, ...props }: { name: IconName; size?: number } & React.SVGProps<SVGSVGElement>) {
  const paths: Record<IconName, React.ReactNode> = {
    bookmark: <path d="M6 3h12v18l-6-4-6 4V3Z" />,
    sofa: <><path d="M5 12V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5M5 17v3m14-3v3M5 12a2 2 0 1 0-4 0v5h22v-5a2 2 0 1 0-4 0v2H5z" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />,
    sparkles: <><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM20 2v4m-2-2h4" /></>,
    message: <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H3l1.6-4.7A8.5 8.5 0 1 1 21 11.5Z" />,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    pin: <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    filter: <><path d="M3 6h18M3 12h18M3 18h18" /><path d="M7 3v6m10 0v6M9 15v6" /></>,
    shield: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" /><path d="m8 12 3 3 5-6" /></>,
    leaf: <><path d="M20 3C8 2 2 8 5 15s15 7 15-12Z" /><path d="M3 22 15 9" /></>,
    chevron: <path d="m9 5 7 7-7 7" />,
    send: <><path d="m22 2-7 20-4-9L2 9 22 2ZM11 13 22 2" /></>,
    box: <><path d="m12 3 9 5v10l-9 5-9-5V8l9-5Zm-9 5 9 5 9-5M12 13v10M7 5.8l10 5.5" /></>,
    home: <><path d="M4 11.5 12 4l8 7.5" /><path d="M6 10v10h12V10" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

/** The logo: a cow sitting in an armchair, line art in ink (also public/brand/aggie-marketplace-mark.svg). */
export function LogoMark({ size = 36 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="logo-mark">
    <path d="M22 62V38q0-6 6-6h44q6 0 6 6v24" />
    <path d="M34 30q-10-5-17-1q3 8 15 7z" fill="currentColor" />
    <path d="M66 30q10-5 17-1q-3 8-15 7z" fill="currentColor" />
    <path d="M39 25q-4-3-4-8M61 25q4-3 4-8" />
    <ellipse cx="50" cy="40" rx="18" ry="16" fill="var(--paper)" />
    <path d="M34 34q2-10 12-12q0 7-6 11q-3 2-6 1z" fill="currentColor" stroke="none" />
    <path d="M62 50q5-2 6-7q-6 1-7 6z" fill="currentColor" stroke="none" />
    <circle cx="43" cy="38" r="2.1" fill="currentColor" stroke="none" />
    <circle cx="57" cy="38" r="2.1" fill="currentColor" stroke="none" />
    <ellipse cx="50" cy="48" rx="9.5" ry="5.5" fill="var(--paper)" />
    <circle cx="46.5" cy="48" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="53.5" cy="48" r="1.3" fill="currentColor" stroke="none" />
    <path d="M28 60h44v12H28z" fill="var(--paper)" />
    <path d="M14 54q0-4 4-4h6q4 0 4 4v22H14zM72 54q0-4 4-4h6q4 0 4 4v22H72z" fill="var(--paper)" />
    <path d="M28 72h44v4H28zM20 76l-2 10M80 76l2 10" />
  </svg>;
}

/** The logo and the name, set in the page font. */
export function Wordmark({ href, className = "" }: { href: string; className?: string }) {
  return <Link href={href} className={`brand${className ? ` ${className}` : ""}`} aria-label="Aggie Marketplace home"><LogoMark /><span>Aggie Marketplace</span></Link>;
}

const navigation = [
  { href: "/browse", label: "Browse" }, { href: "/discover", label: "Discover" },
  { href: "/saved", label: "Saved" }, { href: "/inbox", label: "Inbox" },
];
const tabs = [
  { href: "/dashboard", label: "Home" }, { href: "/browse", label: "Browse" }, { href: "/sell", label: "Sell" },
  { href: "/saved", label: "Saved" }, { href: "/inbox", label: "Inbox" },
];

/** A small black square with a number: unread messages, saved count. */
function Count({ value, label }: { value: number; label: string }) {
  return value > 0 ? <span className="count" aria-label={label}>{value}</span> : null;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { demo, member, saved, notice, notify, displayName, admin, unread } = useMarketplace();
  // Members (UC Davis accounts) and the preview visitor get the full marketplace chrome; everyone else gets a lean public header.
  const appChrome = member || demo;
  const here = (href: string) => pathname === href ? "page" as const : undefined;
  // Always reads "Profile", so it's clearly the account page; wide screens add the student's first name.
  const accountName = !demo ? displayName : "";
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="site-header"><div className="header-inner">
      <Wordmark href={appChrome ? "/dashboard" : "/"} />
      {appChrome ? <>
        <nav className="desktop-nav" aria-label="Main navigation">
          {navigation.map(item => <Link key={item.href} href={item.href} aria-current={here(item.href)}>{item.label}{item.label === "Saved" && <Count value={saved.length} label={`${saved.length} saved`} />}{item.label === "Inbox" && <Count value={unread} label={`${unread} unread`} />}</Link>)}
          {admin && <Link className="nav-admin" href="/admin" aria-current={here("/admin")}>Moderation</Link>}
          <span className="nav-divider" aria-hidden="true" />
          <Link className="sell-link" href="/sell" aria-current={here("/sell")}>Sell an item</Link>
          <Link className="account-link" href="/profile" aria-current={here("/profile")}>Profile{accountName && <span className="account-name"> · {accountName}</span>}</Link>
        </nav>
        <Link className="account-link phone-only" href="/profile" aria-current={here("/profile")}>Profile</Link>
      </> : <nav className="desktop-nav signed-out-actions" aria-label="Main navigation">
        <Link href="/browse" className="wide-only" aria-current={here("/browse")}>Browse</Link>
        <Link href="/#how-it-works" className="wide-only">How it works</Link>
        <span className="nav-divider wide-only" aria-hidden="true" />
        <Link href="/login" aria-current={here("/login")}>Sign in</Link>
        <Link href="/welcome" className="sell-link">Get started</Link>
      </nav>}
    </div></header>
    {demo && <div className="preview-banner"><span>Preview with sample listings.<span className="banner-extra"> Changes stay in this browser.</span></span> <Link href="/welcome">Get started</Link></div>}
    <main id="main-content" tabIndex={-1}>{children}</main>
    <footer className="site-footer"><span>Aggie Marketplace · For UC Davis students. Not run by UC Davis.</span><nav className="footer-links" aria-label="Site information"><Link href="/profile#safety">Community guidelines</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/profile#help">Help &amp; contact</Link></nav></footer>
    {appChrome && <nav className="bottom-nav" aria-label="Mobile navigation">
      {tabs.map(item => <Link key={item.href} href={item.href} aria-current={here(item.href)}>{item.label}{item.label === "Inbox" && unread > 0 && <><span className="count" aria-hidden="true">{unread}</span><span className="sr-only">, {unread} unread</span></>}</Link>)}
    </nav>}
    <div className="toast-region" role="status" aria-live="polite">{notice && <div className="toast"><span>{notice}</span><button aria-label="Dismiss notification" onClick={() => notify("")}>Dismiss</button></div>}</div>
  </>;
}
export function FurniturePhoto({ src, title, className = "", eager = false, sizes = "(max-width: 767px) 45vw, (max-width: 1050px) 35vw, 25vw" }: { src?: string; title: string; className?: string; eager?: boolean; sizes?: string }) {
  const imageSource = src?.trim() || "/images/furniture-placeholder.svg";
  const [source, setSource] = useState(imageSource);
  useEffect(() => setSource(imageSource), [imageSource]);
  return <Image src={source} alt={title} width={800} height={1000} sizes={sizes} unoptimized={!source.startsWith("/images/")} className={className} loading={eager ? "eager" : "lazy"} onError={() => setSource("/images/furniture-placeholder.svg")} />;
}
/**
 * A listing's lead photo on its 4:5 ivory tile. A cleaned photo fills the tile; a seller photo sits whole on the
 * ivory and says so in a small label, so nobody mistakes it for a cleaned one.
 */
export function TilePhoto({ listing, eager = false, sizes, label = true }: { listing: Pick<Listing, "imageUrls" | "title">; eager?: boolean; sizes?: string; label?: boolean }) {
  const { demo } = useMarketplace();
  const photo = leadPhoto(listing);
  // Until uploads get cleaned copies (the photo pipeline), every live photo is the seller's, so the label only
  // means something in the preview, where cleaned and seller photos sit side by side.
  return <div className={`tile-photo is-${photo?.kind ?? "seller"}`}>
    <FurniturePhoto src={photo?.src} title={listing.title} eager={eager} sizes={sizes} />
    {label && demo && photo?.kind === "seller" && <span className="photo-label">Seller photo</span>}
  </div>;
}
/** Price on the photo: a square black tag in the bottom-left corner. Free reads "Free". */
export function PriceTag({ price, className = "" }: { price: number; className?: string }) {
  return <span className={`price-tag${price === 0 ? " is-free" : ""}${className ? ` ${className}` : ""}`}>{priceLabel(price)}</span>;
}
/** The condition, as plain text in the meta line (no coloured badges). */
export function ConditionBadge({ condition, className = "" }: { condition: string; className?: string }) {
  return <span className={`condition-badge${className ? ` ${className}` : ""}`} data-condition={condition}>{condition}</span>;
}
export function ListingCard({ listing, eager = false }: { listing: Listing; eager?: boolean }) {
  const { saved, toggleSave, notify } = useMarketplace();
  const isSaved = saved.includes(listing.id);
  return <article className="listing-card">
    <div className="card-image"><Link href={`/listings/${listing.id}`} tabIndex={-1} aria-hidden="true"><TilePhoto listing={listing} eager={eager} /></Link>
      <PriceTag price={listing.price} className="card-price" />
      {listing.status === "sold" && <span className="status-badge is-sold card-status">Sold</span>}
    </div>
    <div className="card-copy">
      <div className="card-title-row"><h3><Link href={`/listings/${listing.id}`}>{listing.title}</Link></h3>
        <button type="button" className={`save-button ${isSaved ? "is-saved" : ""}`} aria-label={`${isSaved ? "Unsave" : "Save"} ${listing.title}`} aria-pressed={isSaved} onClick={() => toggleSave(listing.id).catch(error => notify(error.message))}>{isSaved ? "Saved" : "Save"}</button></div>
      <p className="card-meta"><ConditionBadge condition={listing.condition} className="is-inline" /><span className="card-area">{listing.area}</span></p>
      {listing.conditionSource && <p className="card-ai-note">{AI_CONDITION_NOTE}</p>}
    </div>
  </article>;
}
/** The first row loads eagerly: one of those photos is usually the page's largest paint. */
export function FurnitureGrid({ listings, className = "" }: { listings: Listing[]; className?: string }) {
  return <div className={`furniture-grid${className ? ` ${className}` : ""}`}>{listings.map((listing, index) => <ListingCard key={listing.id} listing={listing} eager={index < 4} />)}</div>;
}
export function LoadingState({ label = 'Loading furniture', count = 6 }: { label?: string; count?: number }) {
  return <div role="status" aria-label={label} className={`skeleton-grid ${count === 2 ? 'comparison-skeleton' : ''}`}><span className="sr-only">{label}</span>{Array.from({ length: count }, (_, i) => <div aria-hidden="true" className="skeleton" key={i} />)}</div>;
}
/** The loading state drawn in place of a page's signed-out view while that view is hidden (see "First HTML" in globals.css). */
export function PendingView() {
  return <div className="page-container pending-view"><LoadingState label="Loading" /></div>;
}
/** `icon` is accepted for older callers and ignored: empty states are words and one action, no picture. */
export function EmptyState({ title, children, action }: { icon?: IconName; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="empty-state"><h2>{title}</h2><p>{children}</p>{action && <div className="empty-actions">{action}</div>}</div>;
}
export function AccessGate({ children }: { children: React.ReactNode }) {
  const { demo, member, loading } = useMarketplace();
  const pathname = usePathname();
  if (loading) return <LoadingState label="Loading marketplace" />;
  if (!demo && !member) return <EmptyState title="Sign in to see this." action={<><Link href="/welcome" className="button primary">Get started</Link><Link href={`/login?next=${encodeURIComponent(pathname || "/dashboard")}`} className="text-link">Sign in</Link></>}>Every account signs in with a UC Davis Google account, so you know who you&rsquo;re buying from.</EmptyState>;
  return children;
}
