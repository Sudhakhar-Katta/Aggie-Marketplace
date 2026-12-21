"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatCode, isWellFormedCode, normalizeCode, PENDING_INVITE_KEY } from "@/lib/early-access";
import { Countdown, listedLine, useLaunch } from "./launch";
import { useMarketplace } from "./marketplace-provider";
import { LoadingState, Shell } from "./ui";
import { useUrlParams } from "./url-params";

/** "Got an invite code?" for a signed-in student without early access. */
export function InviteForm({ initialCode = "", autoSubmit = false, onDone }: { initialCode?: string; autoSubmit?: boolean; onDone?: () => void }) {
  const { redeem } = useLaunch();
  const { notify } = useMarketplace();
  const id = useId();
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitted = useRef(false);
  async function submit(value: string) {
    if (busy) return;
    setBusy(true); setError("");
    const result = await redeem(value);
    setBusy(false);
    if (result.ok) { notify(result.message); onDone?.(); }
    else setError(result.message);
  }
  useEffect(() => {
    if (!autoSubmit || submitted.current || !isWellFormedCode(normalizeCode(initialCode))) return;
    submitted.current = true;
    void submit(initialCode);
  }, [autoSubmit, initialCode]); // eslint-disable-line react-hooks/exhaustive-deps
  return <form className="invite-form" onSubmit={event => { event.preventDefault(); void submit(code); }}>
    <label htmlFor={id}>Invite code</label>
    <div className="invite-row">
      <input id={id} value={code} onChange={event => setCode(event.target.value)} placeholder="ABCD-EFGH" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} />
      <button type="submit" className="button primary" disabled={busy}>{busy ? "Checking…" : "Use invite"}</button>
    </div>
    {error && <p id={`${id}-error`} role="alert" className="inline-error">{error}</p>}
  </form>;
}

/** The drawing beside every pre-launch panel. */
function Drawing() {
  // eslint-disable-next-line @next/next/no-img-element -- a small static SVG drawing
  return <img className="early-drawing" src="/images/drawings/armchair.svg" alt="" width={260} height={260} aria-hidden="true" />;
}

/** What locked pages show before launch: Browse, Discover, Saved, other people's listings, and (without an invite) Sell. */
export function OpensSoon({ title = "Browsing" }: { title?: string }) {
  const { member, demo, loading } = useMarketplace();
  const { day, listed, canSell } = useLaunch();
  const router = useRouter();
  const signedIn = member || demo;
  if (signedIn && canSell === null) return <Shell><div className="page-container"><LoadingState label="Loading" /></div></Shell>;
  if (signedIn && canSell) return <Shell><div className="page-container early-page">
    <section className="early-panel" aria-labelledby="early-title">
      <p className="early-kicker">Early sellers</p>
      <h1 id="early-title">{title} opens <em>{day}</em>.</h1>
      <p>You&rsquo;re in early, so there&rsquo;ll be plenty to buy on day one. List something you&rsquo;re moving out with and it&rsquo;ll be up when everyone arrives. {listedLine(listed)}</p>
      <Countdown />
      <div className="early-actions">
        <Link href="/sell" className="button primary has-arrow">List an item</Link>
        <Link href="/dashboard" className="text-link">Go to your dashboard</Link>
      </div>
    </section>
    <Drawing />
  </div></Shell>;
  return <Shell><div className="page-container early-page">
    <section className="early-panel" aria-labelledby="early-title">
      <p className="early-kicker">Coming soon</p>
      <h1 id="early-title">Aggie Marketplace opens <em>{day}</em>.</h1>
      <p>Until then, only invited students can list furniture. {signedIn ? "If someone sent you an invite code, enter it here." : "If someone sent you an invite, open their link or sign in and enter the code."}</p>
      <Countdown />
      {signedIn ? <InviteForm onDone={() => router.push("/sell")} />
        : !loading && <div className="early-actions">
          <Link href="/invite" className="button primary has-arrow">I have an invite</Link>
          <Link href="/login" className="text-link">Sign in</Link>
        </div>}
    </section>
    <Drawing />
  </div></Shell>;
}

/** `/invite?code=ABCD-EFGH`: the link a moderator shares. Signed out, it keeps the code and asks for sign-in first. */
export function InvitePage() {
  const { params, reader } = useUrlParams();
  const { member, demo, loading } = useMarketplace();
  const { early, canSell, day } = useLaunch();
  const router = useRouter();
  const code = normalizeCode(params?.get("code") ?? "");
  const signedIn = member || demo;
  // Keep the code while the student signs in; the early-access provider uses it right after.
  useEffect(() => {
    if (!params || loading || signedIn || !isWellFormedCode(code)) return;
    try { localStorage.setItem(PENDING_INVITE_KEY, code); } catch { /* they'll type it after signing in */ }
  }, [params, loading, signedIn, code]);

  const panel = (heading: React.ReactNode, body: React.ReactNode, children?: React.ReactNode) => <Shell>{reader}<div className="page-container early-page">
    <section className="early-panel" aria-labelledby="invite-title">
      <p className="early-kicker">Invite</p>
      <h1 id="invite-title">{heading}</h1>
      <p>{body}</p>
      {children}
    </section>
    <Drawing />
  </div></Shell>;

  if (!params || loading || (signedIn && canSell === null)) return <Shell>{reader}<div className="page-container"><LoadingState label="Loading" /></div></Shell>;
  if (!early) return panel(<>We&rsquo;re <em>open</em>.</>, "Everyone can buy and sell now, no invite needed.", <div className="early-actions"><Link href="/sell" className="button primary has-arrow">List an item</Link><Link href="/browse" className="text-link">Browse furniture</Link></div>);
  if (signedIn && canSell) return panel(<>You&rsquo;re <em>in</em>.</>, `You can list furniture now. Browsing opens to everyone on ${day}, and your pieces will be waiting.`, <div className="early-actions"><Link href="/sell" className="button primary has-arrow">List an item</Link><Link href="/dashboard" className="text-link">Go to your dashboard</Link></div>);
  if (signedIn) return panel(<>Use your <em>invite</em>.</>, "Invited students can list furniture before everyone else arrives.", <InviteForm initialCode={code ? formatCode(code) : ""} autoSubmit={!!code} onDone={() => router.push("/sell")} />);
  return panel(<>You&rsquo;re invited to <em>sell early</em>.</>,
    <>List your furniture before Aggie Marketplace opens to every UC Davis student on {day}. Sign in with your UC Davis Google account first{isWellFormedCode(code) ? <>; your code <strong>{formatCode(code)}</strong> is saved and works right after.</> : <>, then enter your invite code.</>}</>,
    <div className="early-actions"><Link href="/welcome" className="button primary has-arrow">Create account</Link><Link href="/login?next=/invite" className="text-link">I already have an account</Link></div>);
}
