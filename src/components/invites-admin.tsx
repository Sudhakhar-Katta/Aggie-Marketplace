"use client";
import { useCallback, useEffect, useId, useState } from "react";
import { codeFromRandom, formatCode, invitePath, MAX_USES_LIMIT, validateNewInvite, type InviteCode } from "@/lib/early-access";
import { useLaunch } from "./launch";
import { useMarketplace } from "./marketplace-provider";

type Invite = InviteCode & { code: string };
/** Preview mode has no server: its invites live in this browser only. */
const PREVIEW_INVITES_KEY = "aggie-preview-invites-v1";

const readPreview = (): Invite[] => { try { return JSON.parse(localStorage.getItem(PREVIEW_INVITES_KEY) ?? "[]"); } catch { return []; } };
const writePreview = (invites: Invite[]) => { try { localStorage.setItem(PREVIEW_INVITES_KEY, JSON.stringify(invites)); } catch { /* preview only */ } };

/** Moderation → Invites: make invite links for early selling and see how many each has been used. */
export function InvitesSection() {
  const { demo, user, notify } = useMarketplace();
  const { early, day } = useLaunch();
  const nameId = useId(), usesId = useId();
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [label, setLabel] = useState("");
  const [maxUses, setMaxUses] = useState("10");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState("");

  const api = useCallback(async (body: Record<string, unknown>) => {
    if (!user) throw new Error("Sign in again to continue.");
    const response = await fetch("/api/early-access", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Invites aren't working right now. Try again in a minute.");
    return data;
  }, [user]);

  const load = useCallback(async () => {
    if (demo) { setInvites(readPreview()); return; }
    try { setInvites((await api({ action: "list" })).invites); setLoadError(""); }
    catch (e) { setLoadError((e as Error).message); }
  }, [demo, api]);
  useEffect(() => { void load(); }, [load]);

  async function create(event: React.FormEvent) {
    event.preventDefault(); setError("");
    const valid = validateNewInvite({ label, maxUses: Number(maxUses) });
    if ("error" in valid) { setError(valid.error); return; }
    setBusy(true);
    try {
      let made: Invite;
      if (demo) {
        made = { code: codeFromRandom(n => crypto.getRandomValues(new Uint8Array(n))), ...valid, uses: 0, disabled: false, createdAt: Date.now(), createdBy: "preview" };
        writePreview([made, ...readPreview()]);
      } else made = (await api({ action: "create", ...valid })).invite;
      setFresh(made.code); setLabel(""); await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function toggle(invite: Invite) {
    try {
      if (demo) writePreview(readPreview().map(item => item.code === invite.code ? { ...item, disabled: !item.disabled } : item));
      else await api({ action: invite.disabled ? "enable" : "disable", code: invite.code });
      await load();
    } catch (e) { notify((e as Error).message); }
  }

  async function copy(code: string) {
    try { await navigator.clipboard.writeText(`${window.location.origin}${invitePath(code)}`); notify("Invite link copied."); }
    catch { notify("Couldn’t copy. Select the link and copy it instead."); }
  }

  const students = invites?.reduce((sum, invite) => sum + invite.uses, 0) ?? 0;
  return <section className="review-section invites" aria-labelledby="invites-heading">
    <h2 id="invites-heading">Early seller invites{invites ? ` (${students} student${students === 1 ? "" : "s"} in)` : ""}</h2>
    <p className="field-help">{early ? `Until ${day}, only students with an invite can list. Each link works for as many students as you choose.` : "The site is open, so invites aren't needed any more."}{demo ? " Preview: invites stay in this browser." : ""}</p>
    <form className="invite-create" onSubmit={create}>
      <label className="form-field" htmlFor={nameId}>Who it&rsquo;s for<input id={nameId} value={label} onChange={e => setLabel(e.target.value)} maxLength={60} placeholder="Roommates, ski club, Tony's friends" /></label>
      <label className="form-field invite-uses" htmlFor={usesId}>Uses<input id={usesId} type="number" inputMode="numeric" min={1} max={MAX_USES_LIMIT} value={maxUses} onChange={e => setMaxUses(e.target.value)} /></label>
      <button type="submit" className="button primary" disabled={busy}>{busy ? "Making…" : "Make invite link"}</button>
    </form>
    {error && <p role="alert" className="inline-error">{error}</p>}
    {loadError && <p role="alert" className="inline-error">{loadError}</p>}
    {invites && (invites.length ? <ul className="invite-list">
      {invites.map(invite => <li key={invite.code} className={`${invite.disabled ? "is-off" : ""}${invite.code === fresh ? " is-fresh" : ""}`}>
        <div><strong>{invite.label}</strong><span className="field-help"><code>{formatCode(invite.code)}</code> · {invite.uses} of {invite.maxUses} used{invite.disabled ? " · switched off" : invite.uses >= invite.maxUses ? " · used up" : ""}</span></div>
        <div className="invite-actions">
          <button type="button" className="button" onClick={() => void copy(invite.code)}>Copy link</button>
          <button type="button" className="text-button" onClick={() => void toggle(invite)}>{invite.disabled ? "Switch on" : "Switch off"}</button>
        </div>
      </li>)}
    </ul> : <p className="info-note">No invites yet. Make one above and send the link to people who are moving out.</p>)}
  </section>;
}
