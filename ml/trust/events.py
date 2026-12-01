"""Trust event model. Events are plain dicts with camelCase keys, exactly as stored in Firestore `trustEvents`.

Event types (all share id, subjectId, actorId, role, conversationId?, listingId?, createdAt (epoch ms), source, demo):
  exchange-completed      agreedPrice, finalPrice        both sides confirmed
  no-show                 -                              the subject didn't arrive
  price-change-at-pickup  agreedPrice, demandedPrice     subject (seller) asked for more than agreed in chat
  payment-failed          -                              subject (buyer) paid with a fake/reversed payment
  condition-feedback      listedCondition, receivedCondition   buyer's rating of the subject's (seller's) item
  safety-feedback         feltSafe                       actor's answer to "did you feel safe?" about the subject
  user-report             reason, note?                  report filed by the actor against the subject
"""

from __future__ import annotations

from typing import Any

CONDITIONS = ("Like new", "Good", "Fair")
# Buyers can say an item was worse than the worst listing grade.
RECEIVED_CONDITIONS = (*CONDITIONS, "Poor")

BEHAVIORS = ("overgrading", "no-show", "fake-payment", "pickup-price-change", "aggressive")
BEHAVIOR_CATEGORY = {
    "overgrading": "soft-scam",
    "no-show": "hard-scam",
    "fake-payment": "hard-scam",
    "pickup-price-change": "bad-behavior",
    "aggressive": "bad-behavior",
}
BEHAVIOR_LABELS = {
    "overgrading": "Condition overstated",
    "no-show": "No-shows",
    "fake-payment": "Fake payment",
    "pickup-price-change": "Price raised at pickup",
    "aggressive": "Aggressive in person",
}

USER_REPORT_REASONS = {
    "condition-misrepresented": "The item was in worse condition than listed",
    "no-show": "They didn't show up to the meetup",
    "fake-payment": "The payment was fake or reversed",
    "price-changed-at-pickup": "They asked for more money at pickup",
    "aggressive": "They were aggressive or made me feel unsafe",
}
REPORT_BEHAVIOR = {
    "condition-misrepresented": "overgrading",
    "no-show": "no-show",
    "fake-payment": "fake-payment",
    "price-changed-at-pickup": "pickup-price-change",
    "aggressive": "aggressive",
}

EVENT_TYPES = ("exchange-completed", "no-show", "price-change-at-pickup", "payment-failed",
               "condition-feedback", "safety-feedback", "user-report")
EVENT_KEYS = ("id", "type", "subjectId", "actorId", "role", "conversationId", "listingId", "createdAt", "source", "demo",
              "agreedPrice", "finalPrice", "demandedPrice", "listedCondition", "receivedCondition", "feltSafe", "reason", "note")


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value == value and abs(value) != float("inf")


def _price(value: Any) -> bool:
    return _is_number(value) and 0 <= value <= 10000


def _id(value: Any) -> bool:
    return isinstance(value, str) and 0 < len(value) <= 128


def validate_trust_event(event: Any) -> str | None:
    """Why `event` isn't a valid trust event, or None."""
    if not isinstance(event, dict):
        return "Event must be an object."
    extra = next((key for key in event if key not in EVENT_KEYS), None)
    if extra is not None:
        return f'Unknown field "{extra}".'
    if not (_id(event.get("id")) and _id(event.get("subjectId")) and _id(event.get("actorId"))):
        return "Event needs id, subjectId and actorId."
    if event["subjectId"] == event["actorId"]:
        return "Students can't create trust events about themselves."
    if event.get("role") not in ("buyer", "seller"):
        return "Role must be buyer or seller."
    for key in ("conversationId", "listingId"):
        if key in event and not _id(event[key]):
            return f"{key} must be a string."
    if not _is_number(event.get("createdAt")) or event["createdAt"] <= 0:
        return "createdAt must be epoch milliseconds."
    if event.get("source") not in ("app", "simulator"):
        return "source must be app or simulator."
    if not isinstance(event.get("demo"), bool):
        return "demo must be a boolean."
    if event["source"] == "simulator" and not event["demo"]:
        return "Simulated events must be tagged demo: true."
    kind = event.get("type")
    if kind == "exchange-completed":
        return None if _price(event.get("agreedPrice")) and _price(event.get("finalPrice")) else "Completed exchanges need agreedPrice and finalPrice."
    if kind in ("no-show", "payment-failed"):
        return None
    if kind == "price-change-at-pickup":
        if event["role"] != "seller":
            return "Only a seller can change the price at pickup."
        ok = _price(event.get("agreedPrice")) and _price(event.get("demandedPrice")) and event["demandedPrice"] > event["agreedPrice"]
        return None if ok else "demandedPrice must be above agreedPrice."
    if kind == "condition-feedback":
        if event["role"] != "seller":
            return "Condition feedback is about the seller."
        ok = event.get("listedCondition") in CONDITIONS and event.get("receivedCondition") in RECEIVED_CONDITIONS
        return None if ok else "Unknown condition."
    if kind == "safety-feedback":
        return None if isinstance(event.get("feltSafe"), bool) else "feltSafe must be a boolean."
    if kind == "user-report":
        if event.get("reason") not in USER_REPORT_REASONS:
            return "Choose a report reason."
        note = event.get("note")
        return None if note is None or (isinstance(note, str) and len(note) <= 1000) else "Notes are up to 1,000 characters."
    return "Unknown event type."


def condition_gap(listed: str, received: str) -> int:
    """How many grades worse than listed the item arrived (0 when it matched or was better)."""
    return max(0, RECEIVED_CONDITIONS.index(received) - RECEIVED_CONDITIONS.index(listed))
