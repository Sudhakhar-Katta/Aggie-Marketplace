import Link from "next/link";
import { Icon } from "@/components/ui";

export default function NotFound() {
  return <main className="standalone empty-state">
    <Link href="/" className="brand standalone-brand"><span className="brand-mark"><Icon name="sofa" size={22} /></span>Aggie Furniture Plus</Link>
    <span className="empty-icon"><Icon name="search" size={32} /></span>
    <h1>We couldn&rsquo;t find that page.</h1>
    <p>The link may be old, or the listing may have been taken down.</p>
    <div className="standalone-actions"><Link className="button primary" href="/browse">Browse furniture<Icon name="arrow" size={18} /></Link><Link className="button" href="/">Go home</Link></div>
  </main>;
}
