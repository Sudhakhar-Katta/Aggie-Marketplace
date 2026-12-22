"""Rule-based trust score: events, decay, pattern weighting, new accounts, credit, de-duplication, no auto-action."""

import itertools
import re

import pytest

from ml.trust.events import EVENT_KEYS, condition_gap, validate_trust_event
from ml.trust.scoring import DEFAULT_CONFIG, LIVE_CONFIG, score_all, score_document, score_user

DAY = 86_400_000
NOW = 1793491200000
VETERAN = {"uid": "s", "createdAt": NOW - 365 * DAY}
_ids = itertools.count(1)


def event(type_, days_ago=1, **fields):
    n = next(_ids)
    base = {"id": f"e{n}", "type": type_, "subjectId": "s", "actorId": f"a{n}", "role": "seller", "conversationId": f"c{n}",
            "createdAt": NOW - days_ago * DAY, "source": "app", "demo": False}
    base.update(fields)
    return {k: v for k, v in base.items() if v is not None}


def score(events, subject=VETERAN, now=NOW):
    return score_user(subject, events, now)


GOOD = [
    lambda: event("exchange-completed", agreedPrice=400, finalPrice=400),
    lambda: event("no-show"),
    lambda: event("price-change-at-pickup", agreedPrice=400, demandedPrice=480),
    lambda: event("payment-failed", role="buyer"),
    lambda: event("condition-feedback", listedCondition="Like new", receivedCondition="Fair"),
    lambda: event("safety-feedback", feltSafe=False),
    lambda: event("user-report", reason="aggressive", note="Yelled at me."),
]


def test_validate_accepts_each_type_and_rejects_malformed():
    good = [make() for make in GOOD]
    for item in good:
        assert validate_trust_event(item) is None, item["type"]
        assert set(item) <= set(EVENT_KEYS)
    cases = [
        ({**good[1], "actorId": "s"}, "themselves"),
        ({**good[1], "extra": 1}, 'Unknown field "extra"'),
        ({**good[2], "demandedPrice": 300}, "above agreedPrice"),
        ({**good[2], "role": "buyer"}, "seller"),
        ({**good[4], "receivedCondition": "Broken"}, "condition"),
        ({**good[6], "reason": "rude"}, "reason"),
        ({**good[1], "source": "simulator", "demo": False}, "demo: true"),
        ({**good[1], "type": "ban"}, "Unknown event type"),
        ({**good[1], "createdAt": True}, "epoch"),
    ]
    for bad, message in cases:
        assert message in validate_trust_event(bad)


def test_condition_gap():
    assert condition_gap("Like new", "Like new") == 0
    assert condition_gap("Like new", "Good") == 1
    assert condition_gap("Good", "Poor") == 2
    assert condition_gap("Fair", "Like new") == 0


def test_no_evidence_means_zero():
    result = score([event("exchange-completed", agreedPrice=50, finalPrice=50)])
    assert (result["score"], result["band"], result["needsReview"], result["behaviors"], result["reasons"]) == (0, "ok", False, [], [])


def test_one_off_is_at_most_watch_and_pattern_goes_to_review():
    assert score([event("no-show")])["band"] != "review"
    twice = score([event("no-show"), event("no-show")])
    assert twice["band"] == "review"
    assert twice["behaviors"] == ["no-show"]
    assert twice["primaryCategory"] == "hard-scam"
    assert "Didn't show up to 2 meetups" in twice["reasons"][0]


@pytest.mark.parametrize("events,behavior,category", [
    ([("condition-feedback", {"listedCondition": "Like new", "receivedCondition": "Fair"}), ("condition-feedback", {"listedCondition": "Good", "receivedCondition": "Fair"})], "overgrading", "soft-scam"),
    ([("payment-failed", {"role": "buyer"})] * 2, "fake-payment", "hard-scam"),
    ([("price-change-at-pickup", {"agreedPrice": 400, "demandedPrice": 480}), ("price-change-at-pickup", {"agreedPrice": 100, "demandedPrice": 150})], "pickup-price-change", "bad-behavior"),
    ([("safety-feedback", {"feltSafe": False})] * 2, "aggressive", "bad-behavior"),
])
def test_each_behavior_is_detected(events, behavior, category):
    result = score([event(t, **f) for t, f in events])
    assert result["needsReview"]
    assert result["behaviors"][0] == behavior
    assert result["primaryCategory"] == category


def test_price_reason_wording():
    result = score([event("price-change-at-pickup", agreedPrice=400, demandedPrice=480), event("price-change-at-pickup", agreedPrice=100, demandedPrice=150)])
    assert re.search(r"Asked for more than the agreed price at pickup in 2 of 2 sales \(about \$65 more", result["reasons"][0])


def test_decay_halves_points_after_half_life():
    h = DEFAULT_CONFIG.half_life_days
    fresh = score([event("no-show", 1), event("no-show", 1)])
    old = score([event("no-show", 1 + h), event("no-show", 1 + h)])
    assert abs(old["raw"] - fresh["raw"] / 2) < 0.2
    assert old["score"] < fresh["score"]


def test_new_accounts_weigh_more():
    young = score([event("no-show")], {"uid": "s", "createdAt": NOW - 5 * DAY})
    middle = score([event("no-show")], {"uid": "s", "createdAt": NOW - 20 * DAY})
    old = score([event("no-show")])
    assert (young["newAccountFactor"], middle["newAccountFactor"], old["newAccountFactor"]) == (1.5, 1.25, 1)
    assert young["score"] > middle["score"] > old["score"]
    assert any("New account (5 days old)" in r for r in young["reasons"])


def test_clean_exchanges_earn_capped_credit():
    problem = [event("no-show")]
    history = [event("exchange-completed", agreedPrice=20, finalPrice=20) for _ in range(4)]
    assert score(problem + history)["score"] < score(problem)["score"]
    many = [event("exchange-completed", agreedPrice=20, finalPrice=20) for _ in range(40)]
    assert score([event("no-show"), event("no-show"), *many])["raw"] > 0


def test_reports_dont_double_count_or_stack():
    observed = event("no-show", conversationId="c-x", actorId="buyer")
    reported = event("user-report", reason="no-show", conversationId="c-x", actorId="buyer")
    assert score([observed, reported])["raw"] == score([observed])["raw"]
    spam = [event("user-report", reason="aggressive", conversationId=None, actorId="angry") for _ in range(10)]
    assert score(spam)["signals"][0]["incidents"] == 1
    assert not score(spam)["needsReview"]
    many = [event("user-report", reason="aggressive", conversationId=None, actorId=f"r{i}") for i in range(4)]
    assert score(many)["signals"][0]["reporters"] == 4
    assert score(many)["score"] > score(spam)["score"]


def test_ignores_other_subjects_self_events_and_future():
    result = score([event("no-show", subjectId="else"), event("no-show", actorId="s"), event("no-show", -3)])
    assert result["eventCount"] == 0 and result["score"] == 0


def test_never_takes_action():
    result = score([event("payment-failed", role="buyer") for _ in range(8)])
    assert result["needsReview"] and result["score"] <= 100
    forbidden = re.compile(r"^(ban(ned)?|block(ed)?|suspend(ed)?|disabled?|hidden?|restrict(ed)?|actions?|autoBan)$", re.I)
    assert not any(forbidden.match(key) for key in result)
    assert not any(forbidden.match(key) for key in score_document(result))


def test_score_all_sorts_most_suspicious_first():
    events = [event("no-show", subjectId="b"), event("no-show", subjectId="b")]
    subjects = [{"uid": "a", "createdAt": VETERAN["createdAt"]}, {"uid": "b", "createdAt": VETERAN["createdAt"]}]
    assert [s["uid"] for s in score_all(subjects, events, NOW)] == ["b", "a"]


def ai_report(**fields):
    return event("user-report", reason="condition-misrepresented", conditionSource="ai-estimate", **fields)


def test_condition_source_is_only_valid_on_condition_reports_about_the_seller():
    assert validate_trust_event(ai_report()) is None
    assert "conditionSource" in EVENT_KEYS
    for bad in (
        {**ai_report(), "conditionSource": "seller"},
        {**ai_report(), "reason": "aggressive"},
        {**ai_report(), "role": "buyer"},
        event("condition-feedback", listedCondition="Good", receivedCondition="Fair", conditionSource="ai-estimate"),
    ):
        assert "conditionSource is only for" in validate_trust_event(bad)


def test_ai_condition_reports_add_no_points_but_moderators_can_see_them():
    reports = [ai_report() for _ in range(5)]
    result = score(reports)
    assert (result["score"], result["band"], result["behaviors"], result["signals"]) == (0, "ok", [], [])
    assert result["eventCount"] == 5
    assert result["reasons"] == ["5 reports that an item with an AI-estimated condition was worse than listed. Not counted in this score."]
    # The same reports still count when the seller chose the rating.
    seller_rated = score([event("user-report", reason="condition-misrepresented") for _ in range(5)])
    assert seller_rated["score"] > 0
    assert not any("AI-estimated" in reason for reason in seller_rated["reasons"])


def test_ai_condition_reports_dont_change_other_points_or_credit():
    others = [event("no-show", conversationId="n"), event("user-report", reason="aggressive", conversationId="a")]
    trades = [event("exchange-completed", agreedPrice=50, finalPrice=50, conversationId="t")]
    without, with_report = score(others + trades), score(others + trades + [ai_report(conversationId="t")])
    for key in ("score", "band", "behaviors", "signals", "raw"):
        assert with_report[key] == without[key]
    assert with_report["exchanges"]["clean"] == 1



@pytest.mark.parametrize("events", [
    [("user-report", {"reason": r, "conversationId": "c"}) for r in ("no-show", "aggressive", "fake-payment", "price-changed-at-pickup", "condition-misrepresented")],
    [("user-report", {"reason": "aggressive"})] * 12,  # a new chat each time
    [("no-show", {}), ("payment-failed", {}), ("safety-feedback", {"feltSafe": False})] * 3,
])
def test_one_person_alone_cannot_put_someone_up_for_review(events):
    new = {"uid": "s", "createdAt": NOW - 2 * DAY}
    alone = score([event(t, **{**f, "actorId": "angry"}) for t, f in events], new)
    assert alone["band"] == "watch"  # moderators still see it
    if alone["score"] == DEFAULT_CONFIG.review_at - 1:
        assert any("comes from one person" in reason for reason in alone["reasons"])
    joined = score([event(t, **{**f, "actorId": f"p{n % 3}"}) for n, (t, f) in enumerate(events * 2)], new)
    assert joined["band"] == "review"


def test_every_recent_report_reaches_a_moderator():
    """The report form promises "A moderator will look at it"."""
    result = score([event("user-report", reason="aggressive")])
    assert (result["band"], result["behaviors"]) == ("watch", ["aggressive"])
    assert result["reasons"] == ["Reported for aggressive behavior (1 report from 1 person)."]
    assert score([event("user-report", 31, reason="aggressive")])["band"] == "ok"


def test_young_accounts_only_count_more_once_the_site_is_a_month_old():
    opened = LIVE_CONFIG.opened_at
    def factor(day, age):
        now = opened + day * DAY
        return score_user({"uid": "s", "createdAt": now - age * DAY}, [], now, LIVE_CONFIG)["newAccountFactor"]
    assert [factor(-5, 3), factor(3, 3), factor(29, 10)] == [1, 1, 1]
    assert [factor(31, 10), factor(31, 20), factor(31, 45)] == [1.5, 1.25, 1]


def test_trading_with_one_friend_earns_credit_once():
    problem = [event("no-show"), event("no-show")]
    trades = lambda actor: [event("exchange-completed", agreedPrice=5, finalPrice=5, actorId=actor(n)) for n in range(6)]  # noqa: E731
    base, friend, many = score(problem), score(problem + trades(lambda n: "friend")), score(problem + trades(lambda n: f"p{n}"))
    assert abs(base["raw"] - friend["raw"] - DEFAULT_CONFIG.clean_exchange_credit) < 0.2
    assert many["raw"] < friend["raw"]
