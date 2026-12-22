"""Rule-based suspicion score (0 = nothing suspicious, 100 = most suspicious).

Rules, in order:
1. Each event that is evidence of a behavior gets points, decayed by age (half-life `half_life_days`).
2. Evidence about the same incident (same behavior + conversation) counts once, at its strongest; reports without
   a conversation count once per reporter per behavior. A report that repeats an observed no-show doesn't double
   it, and one angry person can't stack reports.
3. The first incident of each behavior counts at `first_incident_factor`; repeats count in full.
   Everything one person says about a student is one point of view: their strongest incident counts in full and the
   rest at `same_person_factor`, whatever the reason or chat.
4. Penalties are multiplied for young accounts (not while the whole site is new), then clean completed exchanges are
   subtracted (capped, and once per trading partner, so two friends can't trade back and forth for credit).
5. The result maps onto 0-100 and a band. "review" means a moderator should look, never an automatic action. It takes
   at least `review_needs_people` different people. With fewer, the student stays on the watch list, which moderators
   and Claude still see. A report from the last `report_visible_days` always puts them at least on the watch list, because
   the report form promises that a moderator will look at it.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field, replace
from typing import Any, Iterable

from .events import BEHAVIOR_CATEGORY, BEHAVIORS, REPORT_BEHAVIOR, condition_gap, is_ai_condition_report

DAY_MS = 86_400_000


def js_round(value: float, places: int = 0) -> float:
    """JavaScript Math.round semantics (halves round up), so scores match the web app's expectations exactly."""
    scale = 10 ** places
    rounded = math.floor(value * scale + 0.5)
    return rounded / scale if places else int(rounded)


@dataclass(frozen=True)
class Points:
    no_show: float = 26
    payment_failed: float = 45
    price_change_base: float = 16
    price_change_per_percent: float = 0.4
    price_change_max: float = 40
    condition_per_grade: float = 16
    unsafe: float = 26
    report: float = 9


@dataclass(frozen=True)
class TrustConfig:
    half_life_days: float = 90
    points: Points = field(default_factory=Points)
    first_incident_factor: float = 0.6
    same_person_factor: float = 0.25
    review_needs_people: int = 2
    clean_exchange_credit: float = 3
    max_credit: float = 18
    # Penalty multiplier for young accounts: (max_age_days, factor), youngest first.
    new_account: tuple[tuple[float, float], ...] = ((14, 1.5), (30, 1.25))
    # When the site opened (epoch ms). Every account is new at first, so a young one says nothing about the student
    # until `opening_days` later. None = the site has been open for a long time.
    opened_at: int | None = None
    opening_days: float = 30
    # score = 100 * (1 - e^(-raw/scale))
    scale: float = 40
    watch_at: int = 25
    review_at: int = 50
    # A behavior is named as a reason once its points reach this.
    behavior_tag_at: float = 16
    report_visible_days: float = 30


DEFAULT_CONFIG = TrustConfig()
# Real students. Opening day is 2027-01-11 00:00 Pacific, the same as NEXT_PUBLIC_LAUNCH_AT in apphosting.yaml.
LIVE_CONFIG = replace(DEFAULT_CONFIG, opened_at=1799654400000)


def _evidence(event: dict, config: TrustConfig) -> tuple[str, float, bool] | None:
    """(behavior, points, is_report) an event contributes before decay and pattern weighting, or None."""
    p = config.points
    kind = event["type"]
    if kind == "no-show":
        return "no-show", p.no_show, False
    if kind == "payment-failed":
        return "fake-payment", p.payment_failed, False
    if kind == "price-change-at-pickup":
        agreed, demanded = event["agreedPrice"], event["demandedPrice"]
        percent = (demanded - agreed) / agreed * 100 if agreed > 0 else 100
        return "pickup-price-change", min(p.price_change_max, p.price_change_base + percent * p.price_change_per_percent), False
    if kind == "condition-feedback":
        gap = condition_gap(event["listedCondition"], event["receivedCondition"])
        return ("overgrading", gap * p.condition_per_grade, False) if gap > 0 else None
    if kind == "safety-feedback":
        return None if event["feltSafe"] else ("aggressive", p.unsafe, False)
    if is_ai_condition_report(event):
        return None
    if kind == "user-report":
        return REPORT_BEHAVIOR[event["reason"]], p.report, True
    return None


def _plural(count: int, word: str, many: str | None = None) -> str:
    return f"{count} {word if count == 1 else (many or word + 's')}"


def score_user(subject: dict, all_events: Iterable[dict], now: int, config: TrustConfig = DEFAULT_CONFIG) -> dict:
    """Score one student. `subject` needs uid and createdAt (epoch ms). Returns a dict with camelCase keys."""
    uid = subject["uid"]
    events = [e for e in all_events if e["subjectId"] == uid and e["actorId"] != uid and e["createdAt"] <= now]

    def decay(event: dict) -> float:
        return 0.5 ** (max(0, now - event["createdAt"]) / DAY_MS / config.half_life_days)

    # 1-2. Group evidence into incidents.
    incidents: dict[str, dict] = {}
    report_stats: dict[str, dict] = {}
    troubled: set[str] = set()
    evidence_count = 0
    for event in events:
        evidence = _evidence(event, config)
        evidence_count += evidence is not None or is_ai_condition_report(event)
        if evidence is None:
            continue
        behavior, base, is_report = evidence
        conversation = event.get("conversationId")
        if conversation:
            troubled.add(conversation)
        if is_report:
            stats = report_stats.setdefault(behavior, {"reports": 0, "reporters": set()})
            stats["reports"] += 1
            stats["reporters"].add(event["actorId"])
        if conversation:
            key = f"{behavior}:c:{conversation}"
        elif is_report:
            key = f"{behavior}:r:{event['actorId']}"
        else:
            key = f"{behavior}:e:{event['id']}"
        points = base * decay(event)
        existing = incidents.get(key)
        if existing is None or points > existing["points"]:
            incidents[key] = {"behavior": behavior, "points": points, "actor": event["actorId"]}

    people: set[str] = set()
    for incident in sorted(incidents.values(), key=lambda i: i["points"], reverse=True):
        if incident["actor"] in people:
            incident["points"] *= config.same_person_factor
        people.add(incident["actor"])

    # 3. Pattern weighting per behavior (the strongest incident counts as the "first").
    age_days = max(0, (now - subject["createdAt"]) / DAY_MS)
    opening = config.opened_at is not None and now < config.opened_at + config.opening_days * DAY_MS
    factor = 1 if opening else next((f for max_age, f in config.new_account if age_days < max_age), 1)
    signals = []
    for behavior in BEHAVIORS:
        found = sorted((i for i in incidents.values() if i["behavior"] == behavior), key=lambda i: i["points"], reverse=True)
        if not found:
            continue
        total = 0.0
        for index, incident in enumerate(found):
            total += incident["points"] * (config.first_incident_factor if index == 0 else 1)
        stats = report_stats.get(behavior)
        signals.append({"behavior": behavior, "category": BEHAVIOR_CATEGORY[behavior], "points": js_round(total * factor, 1),
                        "incidents": len(found), "reports": stats["reports"] if stats else 0,
                        "reporters": len(stats["reporters"]) if stats else 0})
    signals.sort(key=lambda s: s["points"], reverse=True)

    # 4. Credit for clean trades.
    completed = [e for e in events if e["type"] == "exchange-completed"]
    clean = [e for e in completed if not e.get("conversationId") or e["conversationId"] not in troubled]
    newest_with: dict[str, float] = {}  # one credit per trading partner, for the latest trade
    for event in clean:
        newest_with[event["actorId"]] = max(newest_with.get(event["actorId"], 0), decay(event))
    credit = min(config.max_credit, config.clean_exchange_credit * sum(newest_with.values()))
    penalty = 0.0
    for signal in signals:
        penalty += signal["points"]
    raw = max(0, penalty - credit)

    # 5. Score and band.
    score = js_round(100 * (1 - math.exp(-raw / config.scale)))
    held_back = score >= config.review_at and len(people) < config.review_needs_people
    if held_back:
        score = config.review_at - 1
    reported = any(e["type"] == "user-report" and not is_ai_condition_report(e)
                   and now - e["createdAt"] < config.report_visible_days * DAY_MS for e in events)
    report_only = reported and score < config.watch_at
    if report_only:
        score = config.watch_at
    band = "review" if score >= config.review_at else "watch" if score >= config.watch_at else "ok"
    tagged = [s for s in signals if s["points"] >= config.behavior_tag_at or (report_only and s["reports"])]
    behaviors = [s["behavior"] for s in tagged]
    exchanges = {
        "completed": len(completed), "clean": len(clean),
        "asSeller": len({e["conversationId"] for e in events if e["role"] == "seller" and e.get("conversationId")}),
        "asBuyer": len({e["conversationId"] for e in events if e["role"] == "buyer" and e.get("conversationId")}),
    }
    return {
        "uid": uid, "score": score, "band": band, "needsReview": band == "review", "behaviors": behaviors,
        "primaryCategory": BEHAVIOR_CATEGORY[behaviors[0]] if behaviors else None,
        "reasons": _explain(tagged, events, exchanges, age_days, factor, held_back),
        "signals": signals, "exchanges": exchanges, "accountAgeDays": math.floor(age_days), "newAccountFactor": factor,
        "raw": js_round(raw, 1), "eventCount": len(events), "evidenceCount": evidence_count, "computedAt": now,
    }


def _explain(signals: list[dict], events: list[dict], exchanges: dict, age_days: float, factor: float, held_back: bool) -> list[str]:
    reasons = []
    for signal in signals:
        reports = (f" ({_plural(signal['reports'], 'report')} from {_plural(signal['reporters'], 'person', 'people')})"
                   if signal["reports"] else "")
        behavior = signal["behavior"]
        if behavior == "overgrading":
            feedback = [e for e in events if e["type"] == "condition-feedback"]
            gaps = [condition_gap(e["listedCondition"], e["receivedCondition"]) for e in feedback]
            worse = [g for g in gaps if g > 0]
            reasons.append(f"Buyers said the item was worse than listed in {len(worse)} of {_plural(len(feedback), 'rated sale')}, "
                           f"by up to {_plural(max(worse), 'grade')}{reports}." if worse else f"Reported for misrepresenting condition{reports}.")
        elif behavior == "no-show":
            count = sum(1 for e in events if e["type"] == "no-show")
            reasons.append(f"Didn't show up to {_plural(count, 'meetup')}{reports}." if count else f"Reported for not showing up{reports}.")
        elif behavior == "fake-payment":
            count = sum(1 for e in events if e["type"] == "payment-failed")
            reasons.append(f"{_plural(count, 'payment')} marked as fake or reversed{reports}." if count else f"Reported for fake payment{reports}.")
        elif behavior == "pickup-price-change":
            changes = [e for e in events if e["type"] == "price-change-at-pickup"]
            if not changes:
                reasons.append(f"Reported for raising the price at pickup{reports}.")
            else:
                extra = js_round(sum(e["demandedPrice"] - e["agreedPrice"] for e in changes) / len(changes))
                sales = _plural(max(exchanges["asSeller"], len(changes)), "sale")
                reasons.append(f"Asked for more than the agreed price at pickup in {len(changes)} of {sales} (about ${extra} more on average){reports}.")
        elif behavior == "aggressive":
            count = sum(1 for e in events if e["type"] == "safety-feedback" and not e["feltSafe"])
            reasons.append(f"{_plural(count, 'person', 'people')} said they didn't feel safe at the meetup{reports}."
                           if count else f"Reported for aggressive behavior{reports}.")
    if reasons and factor > 1:
        reasons.append(f"New account ({_plural(math.floor(age_days), 'day')} old), so each issue counts more.")
    if held_back:
        reasons.append("All of this comes from one person, so the score stops at the watch list.")
    if reasons and exchanges["clean"]:
        reasons.append(f"{_plural(exchanges['clean'], 'exchange')} went smoothly.")
    ai_reports = sum(1 for e in events if is_ai_condition_report(e))
    if ai_reports:
        reasons.append(f"{_plural(ai_reports, 'report')} that an item with an AI-estimated condition was worse than listed. Not counted in this score.")
    return reasons


def score_all(subjects: Iterable[dict], events: Iterable[dict], now: int, config: TrustConfig = DEFAULT_CONFIG) -> list[dict]:
    """Score every subject, most suspicious first."""
    by_subject: dict[str, list[dict]] = {}
    for event in events:
        by_subject.setdefault(event["subjectId"], []).append(event)
    scores = [score_user(subject, by_subject.get(subject["uid"], []), now, config) for subject in subjects]
    return sorted(scores, key=lambda s: (-s["score"], s["uid"]))


def score_document(score: dict, display_name: str | None = None, source: str = "simulator") -> dict:
    """The trustScores/{uid} Firestore document: what moderators need, plus demo/source tags. Never the ground truth."""
    keys = ("uid", "score", "band", "needsReview", "behaviors", "primaryCategory", "reasons", "eventCount", "accountAgeDays", "computedAt")
    return {**{key: score[key] for key in keys}, "displayName": display_name or score["uid"], "source": source,
            "demo": source == "simulator"}
