"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useMarketplace } from "./marketplace-provider";
import type { Listing } from "@/lib/domain";
import { AI_CONDITION_NOTE, priceLabel } from "@/lib/domain";
import { leadPhoto } from "@/lib/photos";
import { EarlyBanner, useLaunch } from "./launch";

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

/** The logo ("cowch"): a cow sitting in an armchair, ink line art with white fills (also public/brand/cowch.svg). */
export function LogoMark({ size = 36 }: { size?: number }) {
  const fill = "var(--paper)";
  return <svg width={size} height={Math.round(size * 180 / 152)} viewBox="24 20 152 180" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="logo-mark">
    <path d="M79 50 Q75 39 81 30 Q85 40 90 46 Z" fill="currentColor" />
    <path d="M121 50 Q125 39 119 30 Q115 40 110 46 Z" fill="currentColor" />
    <path d="M66 60 Q52 48 38 56 Q44 72 66 74 Z" fill="currentColor" />
    <path d="M134 60 Q148 48 162 56 Q156 72 134 74 Z" fill="currentColor" />
    <path d="M56 104 Q56 98 62 98 H138 Q144 98 144 104 V150" fill={fill} />
    <path d="M62 150 V82 Q62 42 100 42 Q138 42 138 82 V150" fill={fill} />
    <path d="M66 60 Q72 46 88 46 Q90 58 80 64 Q72 68 66 66 Z" fill="currentColor" strokeWidth="0" />
    <path d="M120 46 Q130 50 133 58 Q124 60 120 54 Z" fill="currentColor" strokeWidth="0" />
    <path d="M138 104 Q128 110 130 122 Q134 128 138 126 Z" fill="currentColor" strokeWidth="0" />
    <path d="M62 112 Q70 116 69 126 Q66 130 62 129 Z" fill="currentColor" strokeWidth="0" />
    <ellipse cx="86" cy="76" rx="3.4" ry="4.8" fill="currentColor" stroke="none" />
    <ellipse cx="114" cy="76" rx="3.4" ry="4.8" fill="currentColor" stroke="none" />
    <ellipse cx="100" cy="100" rx="21" ry="13" fill={fill} />
    <ellipse cx="92" cy="97" rx="2.6" ry="2" fill="currentColor" stroke="none" />
    <ellipse cx="108" cy="97" rx="2.6" ry="2" fill="currentColor" stroke="none" />
    <path d="M94 104 Q100 108 106 104" strokeWidth="3.5" />
    <path d="M56 138 Q56 132 64 132 H136 Q144 132 144 138 V156 H56 Z" fill={fill} />
    <path d="M58 172 V110 Q58 96 44 96 Q32 96 32 108 L36 172 Z" fill={fill} />
    <path d="M142 172 V110 Q142 96 156 96 Q168 96 168 108 L164 172 Z" fill={fill} />
    <path d="M58 156 V172 H142 V156" fill={fill} />
    <path d="M50 172 L46 194 H54 L58 172" fill={fill} />
    <path d="M150 172 L154 194 H146 L142 172" fill={fill} />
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
/** Before launch (early sellers mode) there's nothing to browse yet, so those links go. */
const browsingPages = new Set(["/browse", "/discover", "/saved"]);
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
  const { early, closed, locked } = useLaunch();
  // Before launch: no browsing links; without an invite, no selling either (only Home and Profile).
  const open = (item: { href: string }) => locked ? item.href === "/dashboard" : !closed || !browsingPages.has(item.href);
  const shownTabs = tabs.filter(open);
  const here = (href: string) => pathname === href ? "page" as const : undefined;
  // Always reads "Profile", so it's clearly the account page; wide screens add the student's first name.
  const accountName = !demo ? displayName : "";
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="site-header"><div className="header-inner">
      <Wordmark href={appChrome ? "/dashboard" : "/"} />
      {appChrome ? <>
        <nav className="desktop-nav" aria-label="Main navigation">
          {navigation.filter(open).map(item => <Link key={item.href} href={item.href} aria-current={here(item.href)}>{item.label}{item.label === "Saved" && <Count value={saved.length} label={`${saved.length} saved`} />}{item.label === "Inbox" && <Count value={unread} label={`${unread} unread`} />}</Link>)}
          {admin ? <Link className="nav-admin" href="/admin" aria-current={here("/admin")}>Moderation</Link>
            : early && !closed && !demo && <Link className="nav-admin" href="/admin" aria-current={here("/admin")}>Invites</Link>}
          {!locked && <span className="nav-divider" aria-hidden="true" />}
          {!locked && <Link className="sell-link" href="/sell" aria-current={here("/sell")}>Sell an item</Link>}
          <Link className="account-link" href="/profile" aria-current={here("/profile")}>Profile{accountName && <span className="account-name"> · {accountName}</span>}</Link>
        </nav>
        <Link className="account-link phone-only" href="/profile" aria-current={here("/profile")}>Profile</Link>
      </> : <nav className="desktop-nav signed-out-actions" aria-label="Main navigation">
        {!closed && <Link href="/browse" className="wide-only" aria-current={here("/browse")}>Browse</Link>}
        <Link href="/#how-it-works" className="wide-only">How it works</Link>
        <span className="nav-divider wide-only" aria-hidden="true" />
        <Link href="/login" aria-current={here("/login")}>Sign in</Link>
        <Link href="/welcome" className="sell-link">Get started</Link>
      </nav>}
    </div></header>
    <EarlyBanner />
    {demo && <div className="preview-banner"><span>Preview with sample listings.<span className="banner-extra"> Changes stay in this browser.</span></span> <Link href="/welcome">Get started</Link></div>}
    <main id="main-content" tabIndex={-1}>{children}</main>
    <footer className="site-footer"><div className="footer-brand"><Wordmark href={appChrome ? "/dashboard" : "/"} /><span>Furniture from students, for students. Not run by UC Davis.</span></div><nav className="footer-links" aria-label="Site information"><Link href="/guidelines">Community guidelines</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/guidelines#help">Help &amp; contact</Link></nav></footer>
    {appChrome && !locked && <nav className="bottom-nav" aria-label="Mobile navigation" style={shownTabs.length === tabs.length ? undefined : { gridTemplateColumns: `repeat(${shownTabs.length},1fr)` }}>
      {shownTabs.map(item => <Link key={item.href} href={item.href} aria-current={here(item.href)}>{item.label}{item.label === "Inbox" && unread > 0 && <><span className="count" aria-hidden="true">{unread}</span><span className="sr-only">, {unread} unread</span></>}</Link>)}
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
/** A listing's lead photo, filling its 4:5 tile (cropped to fit). The listing page shows every photo whole. */
// `label` is accepted for older callers and ignored: tiles no longer carry a "Seller photo" label.
export function TilePhoto({ listing, eager = false, sizes }: { listing: Pick<Listing, "imageUrls" | "title">; eager?: boolean; sizes?: string; label?: boolean }) {
  const photo = leadPhoto(listing);
  return <div className={`tile-photo is-${photo?.kind ?? "seller"}`}>
    <FurniturePhoto src={photo?.src} title={listing.title} eager={eager} sizes={sizes} />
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
      <button type="button" className={`save-button${isSaved ? " is-saved" : ""}`} aria-label={`${isSaved ? "Unsave" : "Save"} ${listing.title}`} aria-pressed={isSaved} onClick={() => toggleSave(listing.id).catch(error => notify(error.message))}><Icon name="heart" size={20} /></button>
    </div>
    <div className="card-copy">
      <h3><Link href={`/listings/${listing.id}`}>{listing.title}</Link></h3>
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
