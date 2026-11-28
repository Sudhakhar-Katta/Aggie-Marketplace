"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { preferenceStorageKey, useMarketplace } from "./marketplace-provider";
import { Icon } from "./ui";

interface Task { key: string; label: string; done: boolean; href: string; cta: string }

/**
 * A dismissible "Getting started" card shown to members (and the preview visitor) on Browse.
 * Every item is derived from real state — never a stored counter — and the card hides once every
 * task is done or the member dismisses it.
 */
export function GettingStartedChecklist() {
  const { demo, member, uid, preferenceUid, user, saved, conversations, listings, onboarding, saveOnboarding, notify } = useMarketplace();
  const [interactionCount, setInteractionCount] = useState(0);

  // Compare progress comes from the same preference state the Discover flow writes.
  useEffect(() => {
    if (demo) {
      const read = () => {
        try { const raw = preferenceUid ? localStorage.getItem(preferenceStorageKey(preferenceUid)) : null; setInteractionCount(raw ? JSON.parse(raw).state?.interactionCount ?? 0 : 0); }
        catch { setInteractionCount(0); }
      };
      read();
      window.addEventListener("focus", read);
      return () => window.removeEventListener("focus", read);
    }
    if (!member || !user) return;
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/preferences", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ action: "next" }), cache: "no-store" });
        const data = await response.json();
        if (active && response.ok) setInteractionCount(data.state?.interactionCount ?? 0);
      } catch { /* leave at 0 */ }
    })();
    return () => { active = false; };
  }, [demo, member, preferenceUid, user]);

  if ((!demo && !member) || onboarding?.checklistDismissed) return null;

  const intent = onboarding?.intent ?? "both";
  const ownListings = listings.filter(item => item.ownerId === uid);
  const compared = Math.min(interactionCount, 3);

  const tasks: Task[] = [
    { key: "setup", label: "Finish your setup", done: onboarding?.completedAt != null, href: "/welcome", cta: "Finish" },
    { key: "compare", label: `Compare 3 pairs in Discover${compared > 0 && compared < 3 ? ` (${compared}/3)` : ""}`, done: interactionCount >= 3, href: "/discover", cta: "Compare" },
    { key: "save", label: "Save your first find", done: saved.length > 0, href: "/browse", cta: "Browse" },
    intent === "sell"
      ? { key: "sell", label: "List your first item", done: ownListings.length > 0, href: "/sell", cta: "List" }
      : intent === "buy"
        ? { key: "message", label: "Message a seller", done: conversations.length > 0, href: "/browse", cta: "Browse" }
        : { key: "both", label: "Message a seller or list an item", done: conversations.length > 0 || ownListings.length > 0, href: "/sell", cta: "List" },
  ];

  if (tasks.every(task => task.done)) return null;

  async function dismiss() {
    try { await saveOnboarding({ checklistDismissed: true }); }
    catch (error) { notify((error as Error).message); }
  }

  return (
    <section className="getting-started" aria-label="Getting started">
      <header>
        <div><h2>Getting started</h2><p>A few things to get the most out of Aggie Furniture Plus.</p></div>
        <button type="button" className="dismiss" aria-label="Dismiss getting started checklist" onClick={() => void dismiss()}><Icon name="close" size={18} /></button>
      </header>
      <ul>
        {tasks.map(task => (
          <li key={task.key} className={task.done ? "done" : ""}>
            <span className="task-check" aria-hidden="true"><Icon name="check" size={14} /></span>
            <span className="task-label">{task.label}</span>
            <span className="sr-only">{task.done ? "done" : "not done"}</span>
            {!task.done && <Link className="text-link task-link" href={task.href}>{task.cta}<Icon name="arrow" size={14} /></Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
