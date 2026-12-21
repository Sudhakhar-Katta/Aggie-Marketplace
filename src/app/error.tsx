"use client";
import Link from "next/link";
import { Wordmark } from "@/components/ui";

export default function ErrorPage({ retry, reset }: { retry?: () => void; reset?: () => void }) {
  return <main className="standalone empty-state">
    <Wordmark href="/" className="standalone-brand" />
    <h1>Something went wrong.</h1>
    <p>This page didn&rsquo;t load. Your saved furniture and messages are safe. Try again, or head back to browsing.</p>
    <div className="standalone-actions"><button className="button primary" type="button" onClick={() => (retry ?? reset)?.()}>Try again</button><Link className="button" href="/browse">Back to browsing</Link></div>
  </main>;
}
