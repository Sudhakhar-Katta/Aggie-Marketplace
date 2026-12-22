"""The trust agent: rescore students as new events arrive, have Claude review the flagged ones, flag risky chats.

Every pass:
  1. Rescore each student in the queue with the rules (scoring.py) and write trustScores/{uid}.
  2. For anyone in the review or watch band with new evidence since their last finding, gather their chats,
     the reports against them and their listings (with photos), and ask Claude for a finding + suggested action
     (reviewer.py). Write trustFindings/{uid}. A moderator decides on /admin; the agent never bans or hides anyone.
  3. Optionally (--chats), check new chat messages and write chatFlags for risky ones (chat_monitor.py).

    python -m ml.trust.agent --offline --limit 5            # simulated students, in memory (needs ANTHROPIC_API_KEY)
    python -m ml.trust.agent --offline --dry-run            # no API calls: show what would be sent
    $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; python -m ml.trust.agent --watch --chats
    python -m ml.trust.agent --once --live                  # real project (owner only; needs FIREBASE_ADMIN_* env)
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from string import ascii_uppercase

from .events import BEHAVIOR_LABELS, has_ai_estimate
from .scoring import DEFAULT_CONFIG, LIVE_CONFIG, score_document, score_user
from .reviewer import MAX_CONVERSATIONS, ReviewError
from .chat_monitor import split_chat

REVIEW_BANDS = ("review", "watch")
OUTCOMES = {"completed": "both confirmed the exchange", "cancelled": "cancelled", "accepted": "reserved, not finished",
            "pending": "requested", "declined": "declined", "none": "chatting only"}


def both_ends(chats: list[dict], room: int) -> list[dict]:
    """The newest and oldest chats that fit, so newer ones can't push out the oldest."""
    fit = min(len(chats), room)
    return chats[:fit - fit // 2] + chats[len(chats) - fit // 2:]


def review_context(store, uid: str, score: dict, events: list[dict]) -> dict:
    """Everything Claude sees about one student, pseudonymized (THEM / OTHER, conversation letters)."""
    # Conversations with evidence about this student come first.
    flagged = {e.get("conversationId") for e in events if e["type"] not in ("exchange-completed",) and
               not (e["type"] == "safety-feedback" and e.get("feltSafe")) and not (e["type"] == "condition-feedback" and e.get("listedCondition") == e.get("receivedCondition"))}
    # Newest first. Only simulated chats use createdAt, because a student's browser can fake it.
    chats = sorted(store.conversations_for(uid), key=lambda c: c.get("startedAt", c.get("createdAt", 0)), reverse=True)
    conversations = both_ends([c for c in chats if c["id"] in flagged], MAX_CONVERSATIONS)
    conversations += both_ends([c for c in chats if c["id"] not in flagged], MAX_CONVERSATIONS - len(conversations))
    labels = {c["id"]: ascii_uppercase[i] for i, c in enumerate(conversations)}
    reports = [{"reason": e["reason"], "note": e.get("note", ""), "conversation": labels.get(e.get("conversationId"), ""),
                "conditionSource": e.get("conditionSource", "")}
               for e in events if e["type"] == "user-report"]
    items = []
    for c in conversations:
        listing = store.listing(c) or {"title": c.get("listingTitle", "")}
        if "conditionSource" in listing and not has_ai_estimate(listing, store.ai_estimates(c), c):
            listing = {**listing, "conditionSource": None}
        items.append({
            "label": labels[c["id"]], "conversationId": c["id"],
            "role": "seller" if c.get("sellerId") == uid else "buyer",
            "outcome": OUTCOMES.get(c.get("requestStatus"), c.get("requestStatus", "unknown")),
            "listing": {k: listing.get(k) for k in ("title", "condition", "conditionSource", "price", "description", "imageUrls") if listing.get(k) is not None},
            "messages": [{"from": "THEM" if m["senderId"] == uid else "OTHER", "text": m["text"]} for m in store.messages_for(c["id"])],
        })
    subject = store.subject(uid) or {}
    return {"subject": {"uid": uid, "accountAgeDays": score.get("accountAgeDays"), "displayName": subject.get("displayName")},
            "score": score, "reports": reports, "conversations": items, "labels": labels, "chatsLeftOut": len(chats) - len(conversations)}


def needs_review(score: dict, finding: dict | None) -> bool:
    if score["band"] not in REVIEW_BANDS:
        return False
    # Only new evidence is worth another paid review. A clean trade or an aging report must not reopen a decided case.
    if finding is not None and "evidenceCountAtReview" in finding:
        return finding["evidenceCountAtReview"] != score["evidenceCount"]
    return finding is None or finding.get("scoreAtReview") != score["score"] or finding.get("eventCountAtReview") != score["eventCount"]


DECISIONS = {"warned": "Warned", "needs-review": "Needs more review", "no-action": "No action"}  # decisionLabels in src/lib/trust.ts


def earlier_decisions(finding: dict | None) -> list[dict]:
    """Every decision moderators have made about a student, oldest first, so a new finding never erases one."""
    if not finding:
        return []
    earlier = list(finding.get("earlierDecisions", []))
    if finding.get("moderatorDecision"):
        earlier.append({key: finding.get(key) for key in ("moderatorDecision", "decidedBy", "decidedAt")})
    return earlier


def run_once(store, reviewer=None, now: int | None = None, limit: int | None = None, dry_run: bool = False, log=print) -> dict:
    """One pass over the queue. Returns counts. `reviewer` is a TrustReviewer (or test double); None skips Claude."""
    now = now or int(time.time() * 1000)
    stats = {"rescored": 0, "reviewed": 0, "skipped": 0, "errors": 0}
    to_review = []

    def queue_again(uid, subject):  # this pass already read the queue, so the retry happens next pass
        try:
            store.write_pending(uid, {"queuedAt": now, "demo": bool(subject.get("demo"))})
        except Exception as error:
            log(f"  ! {uid}: couldn't be queued again: {error}")

    for uid in store.pending():
        try:
            subject = store.subject(uid) or {"uid": uid, "createdAt": now}
            previous = store.finding(uid)
            events = store.events_for(uid)
            score = score_user({"uid": uid, "createdAt": subject.get("createdAt", now)}, events, now,
                               DEFAULT_CONFIG if subject.get("demo") else LIVE_CONFIG)
            store.write_score(uid, {**score_document(score, subject.get("displayName"), source="simulator" if subject.get("demo") else "app"),
                                    "signals": score["signals"]})
            store.clear_pending(uid)  # last, so a student who fails above stays queued for the next pass
        except Exception as error:
            stats["errors"] += 1
            log(f"  ! {uid}: rescoring failed: {error}")
            continue
        stats["rescored"] += 1
        if needs_review(score, previous):
            to_review.append((score, events, subject, previous))
    to_review.sort(key=lambda item: -item[0]["score"])
    for index, (score, events, subject, previous) in enumerate(to_review):
        uid = score["uid"]
        if limit is not None and index >= limit:
            stats["skipped"] += 1
            queue_again(uid, subject)
            continue
        try:
            context = review_context(store, uid, score, events)
        except Exception as error:  # one failed read must not stop the pass
            stats["errors"] += 1
            log(f"  ! {uid}: not reviewed, couldn't load their chats: {error}")
            queue_again(uid, subject)
            continue
        if dry_run or reviewer is None:
            from .reviewer import build_review_messages
            text = "\n".join(b["text"] for b in build_review_messages(context)[0]["content"] if b["type"] == "text")
            log(f"[dry run] {uid} score {score['score']} ({score['band']}): would send {len(text)} chars, "
                f"{len(context['conversations'])} conversations, {len(context['reports'])} reports")
            if index == 0:
                log(text[:2500] + ("\n…" if len(text) > 2500 else ""))
            queue_again(uid, subject)
            continue
        try:
            finding = reviewer.review(context)
        except (ReviewError, json.JSONDecodeError) as error:
            # Claude answered, but the answer can't be used. Asking again would cost money and probably fail too.
            stats["errors"] += 1
            log(f"  ! {uid}: not reviewed until there's new evidence: {error}")
            continue
        except Exception as error:  # one bad review must not stop the pass
            stats["errors"] += 1
            log(f"  ! {uid}: review failed, trying again next pass: {error}")
            queue_again(uid, subject)
            continue
        labels = {v: k for k, v in context["labels"].items()}
        for item in finding.get("evidence", []):
            item["conversationId"] = labels.get(item.get("conversation"), "")
        try:
            previous = store.finding(uid)  # a moderator may have decided while Claude was reading
        except Exception as error:
            log(f"  ! {uid}: couldn't check for a newer decision: {error}")
        earlier = earlier_decisions(previous)
        if earlier:
            finding["caveats"] = f"Before this review, a moderator chose: {DECISIONS.get(earlier[-1]['moderatorDecision'], 'unknown')}. {finding['caveats']}"
        doc = {"uid": uid, "displayName": subject.get("displayName") or uid, **finding,
               "scoreAtReview": score["score"], "bandAtReview": score["band"], "eventCountAtReview": score["eventCount"],
               "evidenceCountAtReview": score["evidenceCount"], "earlierDecisions": earlier,
               "reviewedAt": now, "status": "open", "moderatorDecision": None, "decidedBy": None, "decidedAt": None,
               "demo": bool(subject.get("demo"))}
        store.write_finding(uid, doc)
        stats["reviewed"] += 1
        behaviors = ", ".join(BEHAVIOR_LABELS[b] for b in finding.get("behaviors", [])) or "none"
        log(f"  {uid}  score {score['score']:>3} {score['band']:<6} → Claude suggests {finding['suggestedAction'].upper()} "
            f"({finding['confidence']}) · {behaviors}\n      {finding['summary']}")
    return stats


def run_chat_pass(store, monitor, now: int | None = None, log=print) -> int:
    """Check messages newer than the stored cursor, and any whose last check failed.
    First run starts from now (history isn't scanned)."""
    now = now or int(time.time() * 1000)
    cursor = store.chat_cursor()
    if cursor is None:
        store.start_chat_cursor()
        return 0
    fresh, cursor = store.new_messages(cursor)
    retries = store.chat_retries()
    unchecked = {cid: set(ids) for cid, ids in retries.items()}
    for m in fresh:
        unchecked.setdefault(m["conversationId"], set()).add(m["id"])
    total = 0
    failed: dict[str, list[str]] = {}

    def try_again(cid, ids, error):
        failed.setdefault(cid, []).extend(sorted(ids))
        log(f"  ! {cid}: chat check failed, trying again next pass: {error}")

    for cid, new_ids in unchecked.items():
        try:
            conversation = store.conversation(cid)
            calls = split_chat(store.messages_for(cid), new_ids) if conversation else []
        except Exception as error:  # one chat must not stop the others
            try_again(cid, new_ids, error)
            continue
        for messages, ids in calls:
            try:
                flags = monitor.check(conversation, messages, ids)
                for flag in flags:
                    flag.update({"status": "open", "createdAt": now, "demo": bool(conversation.get("demo"))})
                    log(f"  ⚑ {cid}: {flag['category']} ({flag['severity']}): {flag['explanation']}")
                store.write_chat_flags(flags)
                total += len(flags)
            except (ReviewError, json.JSONDecodeError) as error:
                # Claude answered, but the answer can't be used. Asking again would cost money and probably fail too.
                log(f"  ! {cid}: new messages not checked ({len(ids)}): {error}")
            except Exception as error:  # only this call's messages are tried again, so finished ones aren't paid for twice
                try_again(cid, ids, error)
    if fresh or retries:
        store.set_chat_cursor(cursor, failed)
    return total


def offline_chat_demo(store, monitor, limit: int, log=print) -> int:
    """Offline: run the chat monitor over a few simulated conversations, risky ones first."""
    risky_types = {"price-change-at-pickup", "payment-failed", "safety-feedback"}
    by_conversation = {}
    for e in store.sim["events"]:
        if e["type"] in risky_types and (e["type"] != "safety-feedback" or not e["feltSafe"]):
            by_conversation.setdefault(e["conversationId"], True)
    ordered = list(by_conversation) + [c for c in store.context["conversations"] if c not in by_conversation]
    total = 0
    for cid in ordered[:limit]:
        conversation = store.context["conversations"][cid]
        messages = store.messages_for(cid)
        flags = monitor.check(conversation, messages, {m["id"] for m in messages})
        for flag in flags:
            flag.update({"status": "open", "demo": True})
            log(f"  ⚑ {cid}: {flag['category']} ({flag['severity']}): “{flag['text']}” · {flag['explanation']}")
        store.write_chat_flags(flags)
        total += len(flags)
    return total


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run the trust agent.", formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--offline", action="store_true", help="simulated students in memory")
    mode.add_argument("--once", action="store_true", help="one pass over Firestore")
    mode.add_argument("--watch", action="store_true", help="keep polling Firestore")
    parser.add_argument("--live", action="store_true", help="allow the real Firebase project (no emulator)")
    parser.add_argument("--chats", action="store_true", help="also run the chat monitor")
    parser.add_argument("--dry-run", action="store_true", help="no Claude calls; print what would be sent")
    parser.add_argument("--limit", type=int, help="max Claude reviews per pass (offline default 5)")
    parser.add_argument("--chat-limit", type=int, default=6, help="offline: conversations for the chat monitor")
    parser.add_argument("--interval", type=int, default=15, help="--watch: seconds between passes")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--output", type=Path, default=Path("ml/artifacts/trust/agent-run.json"))
    parser.add_argument("--export-preview", action="store_true", help="offline: put the findings in src/lib/trust-preview.json")
    args = parser.parse_args(argv)

    reviewer = monitor = None
    if not args.dry_run:
        from .reviewer import TrustReviewer
        from .chat_monitor import ChatMonitor
        reviewer = TrustReviewer()
        monitor = ChatMonitor() if args.chats else None

    if args.offline:
        from .simulator import SIM_EPOCH, simulate
        from .stores import SimStore
        store = SimStore(simulate(seed=args.seed))
        print(f"Offline run on {len(store.subjects)} simulated students (seed {args.seed}).")
        stats = run_once(store, reviewer, now=SIM_EPOCH, limit=args.limit if args.limit is not None else 5, dry_run=args.dry_run)
        flags = offline_chat_demo(store, monitor, args.chat_limit) if monitor else 0
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps({"findings": list(store.findings.values()), "chatFlags": store.flags}, indent=1), encoding="utf-8")
        print(f"\nRescored {stats['rescored']}, reviewed {stats['reviewed']}, skipped {stats['skipped']} (over --limit), "
              f"errors {stats['errors']}, chat flags {flags}. Saved to {args.output}")
        if args.export_preview and not args.dry_run:
            from .export_preview import write_preview
            write_preview(findings=list(store.findings.values()), chat_flags=store.flags)
            print("Updated src/lib/trust-preview.json (preview /admin).")
        return 0

    from .stores import FirestoreStore
    store = FirestoreStore(live=args.live)
    print(f"Trust agent on {'emulator ' if store.emulator else ''}project {store.project}. Ctrl+C to stop." if args.watch else
          f"Trust agent pass on {'emulator ' if store.emulator else ''}project {store.project}.")
    while True:
        stats = run_once(store, reviewer, limit=args.limit, dry_run=args.dry_run)
        flags = run_chat_pass(store, monitor) if monitor else 0
        if stats["rescored"] or flags or args.once:
            print(f"{time.strftime('%H:%M:%S')} rescored {stats['rescored']}, reviewed {stats['reviewed']}, errors {stats['errors']}, chat flags {flags}")
        if args.once:
            return 0
        time.sleep(args.interval)


if __name__ == "__main__":
    sys.exit(main())
