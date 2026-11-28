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
from .simulator import simulate

COLLECTIONS = ("trustEvents", "trustScores")


def build_writes(seed: int, users: int, now: int) -> tuple[list[tuple[str, dict]], list[dict]]:
    """(path, document) pairs for every event and score. Score documents never include the ground-truth profile."""
    sim = simulate(seed=seed, users=users, now=now)
    scores = score_all(sim["users"], sim["events"], now)
    names = {u["uid"]: u["displayName"] for u in sim["users"]}
    writes = [(f"trustEvents/{e['id']}", e) for e in sim["events"]]
    writes += [(f"trustScores/{s['uid']}", score_document(s, names[s["uid"]])) for s in scores]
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
    events = len(writes) - len(scores)
    if not confirm(f"About to write {events} demo trust events and {len(scores)} demo trust scores ({flagged} flagged for review).", args.yes):
        print("Aborted. Nothing was written.")
        return 1
    db.set_many(writes)
    print(f"Wrote {events} trust events and {len(scores)} trust scores ({flagged} need review). Open /admin to see them.")
    print("Remove them with: python -m ml.trust.seed --clear")
    return 0


if __name__ == "__main__":
    sys.exit(main())
