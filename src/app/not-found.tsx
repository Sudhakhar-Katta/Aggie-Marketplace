import Link from "next/link";
import { Wordmark } from "@/components/ui";

export default function NotFound() {
  return <main className="standalone empty-state">
    <Wordmark href="/" className="standalone-brand" />
    <h1>We couldn&rsquo;t find that page.</h1>
    <p>The link may be old, or the listing may have been taken down.</p>
    <div className="standalone-actions"><Link className="button primary" href="/browse">Browse furniture</Link><Link className="button" href="/">Go home</Link></div>
  </main>;
}
