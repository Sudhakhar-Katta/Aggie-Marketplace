"use client";
import Link from "next/link";
import { Icon } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="standalone empty-state">
    <Link href="/" className="brand standalone-brand"><span className="brand-mark"><Icon name="sofa" size={22} /></span>Aggie Furniture Plus</Link>
    <span className="empty-icon"><Icon name="close" size={32} /></span>
    <h1>Something went wrong.</h1>
    <p>This page didn&rsquo;t load. Your saved furniture and messages are safe. Try again, or head back to browsing.</p>
    <div className="standalone-actions"><button className="button primary" onClick={reset}>Try again</button><Link className="button" href="/browse">Back to browsing</Link></div>
  </main>;
}
