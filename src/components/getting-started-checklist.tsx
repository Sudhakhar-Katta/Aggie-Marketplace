"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { preferenceStorageKey, useMarketplace } from "./marketplace-provider";
import { Icon } from "./ui";
import { useLaunch } from "./launch";
import { saveError } from "@/lib/auth-client";
import { defaultOnboarding, firstUnfinishedStep } from "@/lib/onboarding";

interface Task { key: string; label: string; done: boolean; href: string; cta: string }

/**
 * A dismissible "Getting started" card shown to members (and the preview visitor) on Browse.
 * Every item is derived from real state — never a stored counter — and the card hides once every
 * task is done or the member dismisses it.
 */
export function GettingStartedChecklist() {
  const { demo, member, uid, preferenceUid, user, displayName, saved, conversations, listings, onboarding, saveOnboarding, notify } = useMarketplace();
  const [interactionCount, setInteractionCount] = useState(0);
  const { closed } = useLaunch();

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
  // Straight to the first unfinished step, never step 1's "Create account" (the student already has one).
  const resumeStep = firstUnfinishedStep(onboarding ?? defaultOnboarding, { signedIn: true, member: true, named: demo || displayName.length > 0 });

  // Before launch there's nothing to compare, save or message about yet: just the setup and a first listing.
  const tasks: Task[] = closed ? [
    { key: "setup", label: "Finish your setup", done: onboarding?.completedAt != null, href: `/welcome?step=${resumeStep}`, cta: "Finish" },
    { key: "sell", label: "List your first item", done: ownListings.length > 0, href: "/sell", cta: "List" },
  ] : [
    { key: "setup", label: "Finish your setup", done: onboarding?.completedAt != null, href: `/welcome?step=${resumeStep}`, cta: "Finish" },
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
    catch (error) { notify(saveError(error)); }
  }

  return (
    <section className="getting-started" aria-label="Getting started">
      <header>
        <h2>Getting started</h2>
        <button type="button" className="dismiss" aria-label="Hide getting started checklist" onClick={() => void dismiss()}>Hide</button>
      </header>
      <ul>
        {tasks.map(task => (
          <li key={task.key} className={task.done ? "done" : ""}>
            <span className="task-check" aria-hidden="true"></span>
            <span className="task-label">{task.label}</span>
            <span className="sr-only">{task.done ? "done" : "not done"}</span>
            {!task.done && <Link className="text-link task-link" href={task.href}>{task.cta}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
