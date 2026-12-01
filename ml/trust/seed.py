"""Score a simulated population and write it to the LOCAL Firestore emulator, tagged demo: true, so the /admin
moderation page has people to review while `npm run dev:local` runs. Emulator-only (never the real project).

    $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; python -m ml.trust.seed           # asks you to type yes
    $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; python -m ml.trust.seed --clear   # deletes demo trust docs only
Options: --yes (skip the prompt) --seed N --users N
"""

from __future__ import annotations

import argparse
import sys
import time

from .firestore_emulator import EmulatorFirestore, target_error
from .scoring import score_all, score_document
from .sim_context import simulate_context
from .simulator import simulate

# Every collection seed writes to; --clear removes only demo: true documents from these.
COLLECTIONS = ("trustEvents", "trustScores", "trustSubjects", "trustQueue", "trustFindings", "chatFlags", "conversations")
SUBCOLLECTIONS = ("messages",)


def build_writes(seed: int, users: int, now: int) -> tuple[list[tuple[str, dict]], list[dict]]:
    """(path, document) pairs for every event and score. Score documents never include the ground-truth profile."""
    sim = simulate(seed=seed, users=users, now=now)
    context = simulate_context(sim)
    scores = score_all(sim["users"], sim["events"], now)
    names = {u["uid"]: u["displayName"] for u in sim["users"]}
    writes = [(f"trustEvents/{e['id']}", e) for e in sim["events"]]
    writes += [(f"trustSubjects/{u['uid']}", {"displayName": u["displayName"], "createdAt": u["createdAt"], "demo": True}) for u in sim["users"]]
    writes += [(f"trustScores/{s['uid']}", score_document(s, names[s["uid"]])) for s in scores]
    # Queue the people the agent should review (Claude layer), so `python -m ml.trust.agent --once` has work.
    writes += [(f"trustQueue/{s['uid']}", {"queuedAt": now, "demo": True}) for s in scores if s["band"] in ("review", "watch")]
    for cid, conversation in context["conversations"].items():
        listing = context["listings"][conversation["listingId"]]
        doc = {k: v for k, v in conversation.items() if k != "id"}
        doc["demoListing"] = {k: listing[k] for k in ("title", "condition", "price", "description", "imageUrls")}
        writes.append((f"conversations/{cid}", doc))
        writes += [(f"conversations/{cid}/messages/{m['id']}", {"senderId": m["senderId"], "text": m["text"], "createdAt": m["createdAt"], "demo": True})
                   for m in context["messages"][cid]]
    return writes, scores


def confirm(question: str, assume_yes: bool) -> bool:
    if assume_yes:
        return True
    return input(f"{question} Type yes to continue: ").strip().lower() == "yes"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write simulated trust events + scores to the Firestore emulator.")
    parser.add_argument("--yes", action="store_true")
    parser.add_argument("--clear", action="store_true", help="delete demo: true trust documents instead")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--users", type=int, default=200)
    args = parser.parse_args(argv)
    problem = target_error()
    if problem:
        print(f"ml.trust.seed refused: {problem}", file=sys.stderr)
        return 1
    db = EmulatorFirestore()
    print(f"Project: {db.project} (emulator)")

    if args.clear:
        found = {name: db.find_names(name, "demo", True) for name in COLLECTIONS}
        found.update({name: db.find_names(name, "demo", True, all_descendants=True) for name in SUBCOLLECTIONS})
        for name, docs in found.items():
            print(f"  {name}: {len(docs)} demo documents")
        total = sum(len(docs) for docs in found.values())
        if not total:
            print("Nothing to delete.")
            return 0
        if not confirm(f"Delete these {total} demo documents?", args.yes):
            print("Aborted. Nothing was deleted.")
            return 1
        db.delete_names([n for docs in found.values() for n in docs])
        print(f"Deleted {total} demo trust documents.")
        return 0

    writes, scores = build_writes(args.seed, args.users, int(time.time() * 1000))
    flagged = sum(1 for s in scores if s["needsReview"])
    events = sum(1 for path, _ in writes if path.startswith("trustEvents/"))
    chats = sum(1 for path, _ in writes if "/messages/" in path)
    if not confirm(f"About to write {events} demo trust events, {len(scores)} demo trust scores ({flagged} flagged for review) "
                   f"and {chats} fictional chat messages ({len(writes)} documents).", args.yes):
        print("Aborted. Nothing was written.")
        return 1
    db.set_many(writes)
    print(f"Wrote {events} trust events, {len(scores)} trust scores ({flagged} need review) and {chats} chat messages. Open /admin to see them.")
    print("Have Claude review the flagged ones: python -m ml.trust.agent --once  (add --dry-run to skip API calls)")
    print("Remove them with: python -m ml.trust.seed --clear")
    return 0


if __name__ == "__main__":
    sys.exit(main())
