"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="standalone empty-state"><h1>Something went wrong.</h1><p>Please try loading the marketplace again.</p><button className="button primary" onClick={reset}>Try again</button></main>;
}
