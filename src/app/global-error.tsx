"use client";
import "./globals.css";

/**
 * Shown when the root layout itself fails, so it brings its own <html> and <body> (and the global styles) and
 * nothing that needs the marketplace provider. Plain <a> links: the app's router may be what broke.
 */
export default function GlobalError({ retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  return <html lang="en"><body>
    <title>Something went wrong | Aggie Marketplace</title>
    <main className="standalone empty-state">
      <h1>Something went wrong.</h1>
      <p>Aggie Marketplace didn&rsquo;t load. Your saved furniture and messages are safe. Try again, or go back to the home page.</p>
      <div className="standalone-actions"><button type="button" className="button primary" onClick={() => (retry ?? reset)?.()}>Try again</button><a className="button" href="/">Go home</a></div>
    </main>
  </body></html>;
}
