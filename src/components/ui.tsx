"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useMarketplace } from "./marketplace-provider";
import type { Listing } from "@/lib/domain";
import { AI_CONDITION_NOTE, priceLabel } from "@/lib/domain";
import { displayTitle, isDemoListing, listedAgo } from "@/lib/listing-display";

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
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}
const navigation: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "Home", icon: "home" }, { href: "/browse", label: "Browse", icon: "sofa" },
  { href: "/discover", label: "Discover", icon: "sparkles" },
  { href: "/saved", label: "Saved", icon: "heart" }, { href: "/inbox", label: "Inbox", icon: "message" },
];
// Bottom tab bar: Home, Browse, Sell (centre), Saved, Inbox. Discover is reachable from Home and Browse.
const mobileLeft = navigation.filter(item => item.href === "/dashboard" || item.href === "/browse");
const mobileRight = navigation.filter(item => item.href === "/saved" || item.href === "/inbox");
export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { demo, member, saved, notice, notify, user, admin, unread } = useMarketplace();
  // Members (UC Davis accounts) and the preview visitor get the full marketplace chrome; everyone else gets a lean public header.
  const appChrome = member || demo;
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="site-header"><div className="header-inner">
      <Link href={appChrome ? "/dashboard" : "/"} className="brand" aria-label="Aggie Furniture Plus home"><span className="brand-mark"><Icon name="sofa" size={22} /></span><span>Aggie Furniture<span className="brand-plus"> Plus</span></span></Link>
      {appChrome ? <>
        <nav className="desktop-nav" aria-label="Main navigation">{navigation.map(item => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}>{item.label}{item.label === "Saved" && saved.length > 0 && <span className="count">{saved.length}</span>}{item.label === "Inbox" && unread > 0 && <span className="count unread-count" aria-label={`${unread} unread`}>{unread}</span>}</Link>)}{admin && <Link className="nav-admin" href="/admin" aria-current={pathname === "/admin" ? "page" : undefined}>Moderation</Link>}</nav>
        <div className="header-actions"><Link className="button primary sell-link" href="/sell" aria-label="Sell furniture"><Icon name="plus" size={18} /><span>Sell furniture</span></Link><Link href="/profile" className="avatar" aria-label={user ? "Your profile" : "Your account"}><Icon name="user" size={20} /></Link></div>
      </> : <div className="header-actions signed-out-actions"><Link className="text-link" href="/login">Sign in</Link><Link className="button primary" href="/welcome">Get started<Icon name="arrow" size={18} /></Link></div>}
    </div></header>
    {demo && <div className="preview-banner"><span>Preview with sample listings.<span className="banner-extra"> Changes stay in this browser.</span></span> <Link href="/welcome">Get started</Link></div>}
    <main id="main-content" tabIndex={-1}>{children}</main>
    <footer className="site-footer"><span>Aggie Furniture Plus · Made for the UC Davis community</span><nav className="footer-links" aria-label="Site information"><Link href="/profile#safety">Community & safety <Icon name="arrow" size={16} /></Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav></footer>
    {appChrome && <nav className="bottom-nav" aria-label="Mobile navigation">
      {mobileLeft.map(item => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}><Icon name={item.icon} /><span>{item.label}</span></Link>)}
      <Link href="/sell" className="mobile-sell" aria-current={pathname === "/sell" ? "page" : undefined}><span className="sell-circle"><Icon name="plus" /></span><span>Sell</span></Link>
      {mobileRight.map(item => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}><span className="nav-icon"><Icon name={item.icon} />{item.label === "Inbox" && unread > 0 && <span className="nav-dot" aria-hidden="true" />}</span><span>{item.label}{item.label === "Inbox" && unread > 0 && <span className="sr-only">, {unread} unread</span>}</span></Link>)}
    </nav>}
    <div className="toast-region" role="status" aria-live="polite">{notice && <div className="toast"><Icon name="check" size={18} /><span>{notice}</span><button aria-label="Dismiss notification" onClick={() => notify("")}><Icon name="close" size={16} /></button></div>}</div>
  </>;
}
export function FurniturePhoto({ src, title, className = "", eager = false }: { src?: string; title: string; className?: string; eager?: boolean }) {
  const imageSource = src?.trim() || "/images/furniture-placeholder.svg";
  const [source, setSource] = useState(imageSource);
  useEffect(() => setSource(imageSource), [imageSource]);
  return <Image src={source} alt={title} width={700} height={600} sizes="(max-width: 767px) 45vw, (max-width: 1050px) 35vw, 28vw" unoptimized={!source.startsWith("/images/")} className={className} loading={eager ? "eager" : "lazy"} onError={() => setSource("/images/furniture-placeholder.svg")} />;
}
/** Price on the photo: navy pill, lime when free (DESIGN.md price-tag). */
export function PriceTag({ price, className = "" }: { price: number; className?: string }) {
  return <span className={`price-tag${price === 0 ? " is-free" : ""}${className ? ` ${className}` : ""}`}>{priceLabel(price)}</span>;
}
/** The one condition badge used by every card (Condition Green, white text). */
export function ConditionBadge({ condition, className = "" }: { condition: string; className?: string }) {
  return <span className={`condition-badge${className ? ` ${className}` : ""}`} data-condition={condition}>{condition}</span>;
}
/** Condition badge plus, when Claude estimated it from the photos, a short "AI estimate" marker (full note for screen readers). */
export function ConditionWithSource({ listing }: { listing: Pick<Listing, "condition" | "conditionSource"> }) {
  return <span className="condition-group"><ConditionBadge condition={listing.condition} className="is-inline" />{listing.conditionSource && <span className="ai-mark" title={AI_CONDITION_NOTE}><span aria-hidden="true" className="ai-long">AI estimate</span><span aria-hidden="true" className="ai-short">AI</span><span className="sr-only">{AI_CONDITION_NOTE}</span></span>}</span>;
}
/** Sold / Demo markers in the photo's top-left corner. */
export function CardFlags({ listing }: { listing: Listing }) {
  const demo = isDemoListing(listing);
  if (listing.status !== "sold" && !demo) return null;
  return <span className="card-flags">{listing.status === "sold" && <span className="status-badge is-sold card-status">Sold</span>}{demo && <span className="status-badge is-demo">Demo</span>}</span>;
}
/**
 * The grid card. One anatomy on every screen: photo (price on it), a two-line title, one meta line.
 * When the active filters already fix the pickup area, the meta line says how long ago it was listed instead.
 */
export function ListingCard({ listing, areaFixed = false }: { listing: Listing; areaFixed?: boolean }) {
  const { saved, toggleSave, notify } = useMarketplace();
  const isSaved = saved.includes(listing.id);
  const title = displayTitle(listing);
  const ago = areaFixed ? listedAgo(listing.createdAt) : "";
  return <article className="listing-card">
    <div className="card-image"><Link href={`/listings/${listing.id}`} tabIndex={-1} aria-hidden="true"><FurniturePhoto src={listing.imageUrls[0]} title={title} /></Link>
      <PriceTag price={listing.price} className="card-price" />
      <CardFlags listing={listing} />
      <button className={`save-button ${isSaved ? "is-saved" : ""}`} aria-label={`${isSaved ? "Unsave" : "Save"} ${title}`} aria-pressed={isSaved} onClick={() => toggleSave(listing.id).catch(error => notify(error.message))}><Icon name="heart" size={20} fill={isSaved ? "currentColor" : "none"} /></button>
    </div>
    <div className="card-copy"><h3><Link href={`/listings/${listing.id}`}>{title}</Link></h3><p className="card-meta"><ConditionWithSource listing={listing} />{ago ? <span className="card-area"><span className="ago-prefix">Listed </span>{ago.replace(/^Listed /, "")}</span> : <span className="card-area"><Icon name="pin" size={14} />{listing.area}</span>}</p></div>
  </article>;
}
export function FurnitureGrid({ listings, areaFixed = false }: { listings: Listing[]; areaFixed?: boolean }) {
  return <div className="furniture-grid">{listings.map(listing => <ListingCard key={listing.id} listing={listing} areaFixed={areaFixed} />)}</div>;
}
export function LoadingState({ label = 'Loading furniture', count = 6 }: { label?: string; count?: number }) {
  return <div role="status" aria-label={label} className={`skeleton-grid ${count === 2 ? 'comparison-skeleton' : ''}`}><span className="sr-only">{label}</span>{Array.from({ length: count }, (_, i) => <div aria-hidden="true" className="skeleton" key={i} />)}</div>;
}
/** The loading state drawn in place of a page's signed-out view while that view is hidden (see "First HTML" in globals.css). */
export function PendingView() {
  return <div className="page-container pending-view"><LoadingState label="Loading" /></div>;
}
export function EmptyState({ icon = "sofa", title, children, action }: { icon?: IconName; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><Icon name={icon} size={32} /></span><h2>{title}</h2><p>{children}</p>{action}</div>;
}
export function AccessGate({ children }: { children: React.ReactNode }) {
  const { demo, member, loading } = useMarketplace();
  const pathname = usePathname();
  if (loading) return <LoadingState label="Loading marketplace" />;
  if (!demo && !member) return <EmptyState icon="shield" title="Your student community starts here." action={<><Link href="/welcome" className="button primary">Get started<Icon name="arrow" size={18} /></Link><p style={{ marginTop: 12 }}><Link href={`/login?next=${encodeURIComponent(pathname || "/dashboard")}`} className="text-link">Sign in</Link></p></>}>Sign in with your UC Davis Google account to browse furniture and connect with other Aggies.</EmptyState>;
  return children;
}
