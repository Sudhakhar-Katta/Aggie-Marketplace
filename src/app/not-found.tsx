import Link from "next/link";

export default function NotFound() {
  return <main className="standalone empty-state">
    <Link href="/" className="brand standalone-brand">aggie market.</Link>
    <h1>We couldn&rsquo;t find that page.</h1>
    <p>The link may be old, or the listing may have been taken down.</p>
    <div className="standalone-actions"><Link className="button primary" href="/browse">Browse furniture</Link><Link className="button" href="/">Go home</Link></div>
  </main>;
}
