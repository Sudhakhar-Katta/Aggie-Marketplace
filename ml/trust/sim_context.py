"""Fake chats and listings for a simulated population, so the Claude layer can be exercised offline.

Generated from the simulation's events with a separate PRNG stream, so adding chats never changes the events,
scores or evaluation metrics of a seed. Everything is fictional and tagged demo: true.
"""

from __future__ import annotations

import math
from collections import defaultdict

from .events import CONDITIONS, condition_gap
from .simulator import rng

FURNITURE = ["IKEA Malm desk", "gray two-seat sofa", "oak bookshelf", "twin bed frame", "floor lamp", "mesh desk chair",
             "round dining table", "three-drawer dresser", "futon couch", "standing desk", "nightstand", "cube organizer"]
SPOTS = ["the MU", "the Silo", "Shields Library", "the ARC", "the Death Star bus stop", "Segundo dining commons"]

# Lines by scenario. {price}, {more}, {item}, {spot}, {condition} are filled in.
OPENERS_BUYER = ["Hi! Is the {item} still available?", "Hey, interested in the {item}. Could I pick it up this week?",
                 "Hi, is the {item} still up? I can do ${price}."]
OPENERS_SELLER = ["Yes, still available! ${price} works.", "Yep! ${price} and it's yours.", "Still available, ${price} is fine."]
CONDITION_CLAIMS = ["It's {condition}, barely used.", "Honestly it's in {condition} shape, no issues.", "{condition}, no scratches at all."]
PLANS = ["Can we meet at {spot} tomorrow at 4?", "How about {spot} Friday around noon?", "Does {spot} at 6 tonight work?"]
CONFIRMS = ["Works for me, see you then!", "Perfect, see you there.", "Sounds good 👍"]
HONEST_WRAP = ["Thanks again, it looks great!", "Got home fine, thanks!", "Thanks, enjoy it!"]

NO_SHOW_ABSENT = ["On my way!", "Running 5 min late, almost there", "Leaving now"]
NO_SHOW_WAITING = ["I'm here at {spot}, where are you?", "Still waiting, are you coming?", "Here at {spot} now, can you see me?"]
NO_SHOW_GIVE_UP = ["It's been 30 minutes, I'm leaving.", "Never mind, I'm heading home.", "Okay I guess you're not coming."]
HAGGLE = ["Actually someone else offered ${more}, so I need ${more} now.", "Price went up to ${more}, gas money and all.",
          "I know we said ${price} but it's ${more} now or I keep it."]
HAGGLE_REPLY = ["We agreed on ${price} in chat though.", "That's not what we agreed.", "Seriously? I came all the way here."]
FAKE_PAY = ["Sent! Check your Venmo.", "Just paid, here's the screenshot.", "Payment's done, it might take a day to show up."]
FAKE_PAY_REPLY = ["I don't see anything on my end.", "Nothing came through yet.", "The payment got reversed??"]
AGGRESSIVE = ["Stop wasting my time, just take it.", "Are you calling me a liar? Pay up.", "You're seriously annoying, hurry up."]
UNSAFE_REPLY = ["Please don't talk to me like that.", "I'm leaving, this isn't okay.", "Okay, I don't feel comfortable."]
CONDITION_COMPLAINT = ["This is not {condition} at all, there's a big crack.", "The drawer is broken, you said it was {condition}.",
                       "There's a stain all over it, not what the photos showed."]


def _sentence(text: str) -> str:
    return text[:1].upper() + text[1:]


def simulate_context(sim: dict) -> dict:
    """{"listings": {listingId: {...}}, "messages": {conversationId: [...]}, "conversations": {conversationId: {...}}}."""
    random = rng((sim["meta"]["seed"] * 7919 + 17) & 0xFFFFFFFF)

    def pick(items):
        return items[math.floor(random() * len(items))]

    names = {u["uid"]: u["displayName"] for u in sim["users"]}
    by_conversation: dict[str, list[dict]] = defaultdict(list)
    for event in sim["events"]:
        if event.get("conversationId"):
            by_conversation[event["conversationId"]].append(event)

    listings, messages, conversations = {}, {}, {}
    for cid in sorted(by_conversation):
        events = by_conversation[cid]
        kinds = {e["type"] for e in events}
        seller = next((e["subjectId"] if e["role"] == "seller" else e["actorId"]) for e in events)
        buyer = next((e["actorId"] if e["role"] == "seller" else e["subjectId"]) for e in events)
        start = min(e["createdAt"] for e in events) - 2 * 86_400_000
        feedback = next((e for e in events if e["type"] == "condition-feedback"), None)
        listed = feedback["listedCondition"] if feedback else pick(CONDITIONS)
        price = next((e.get("agreedPrice") for e in events if "agreedPrice" in e), pick([10, 25, 40, 60, 90]))
        item = pick(FURNITURE)
        lid = events[0]["listingId"]
        listings[lid] = {"id": lid, "ownerId": seller, "title": item[0].upper() + item[1:], "condition": listed, "price": price,
                         "description": f"Fictional {item}, listed as {listed.lower()}.", "imageUrls": [], "demo": True}
        conversations[cid] = {"id": cid, "listingId": lid, "listingTitle": listings[lid]["title"], "buyerId": buyer, "sellerId": seller,
                              "participantIds": [buyer, seller], "buyerName": names[buyer], "sellerName": names[seller],
                              "createdAt": start, "requestStatus": "completed" if "exchange-completed" in kinds else "cancelled", "demo": True}
        fill = {"price": price, "item": item, "spot": pick(SPOTS), "condition": listed.lower()}
        lines: list[tuple[str, str]] = [
            (buyer, pick(OPENERS_BUYER)), (seller, pick(OPENERS_SELLER)), (seller, pick(CONDITION_CLAIMS)),
            (buyer, pick(PLANS)), (seller, pick(CONFIRMS)),
        ]
        no_show = next((e for e in events if e["type"] == "no-show"), None)
        if no_show:
            absent, waiting = no_show["subjectId"], no_show["actorId"]
            lines += [(absent, pick(NO_SHOW_ABSENT)), (waiting, pick(NO_SHOW_WAITING)), (waiting, pick(NO_SHOW_GIVE_UP))]
        else:
            change = next((e for e in events if e["type"] == "price-change-at-pickup"), None)
            if change:
                fill["more"] = change["demandedPrice"]
                lines += [(seller, pick(HAGGLE)), (buyer, pick(HAGGLE_REPLY))]
            for e in events:
                if e["type"] == "safety-feedback" and not e["feltSafe"]:
                    lines += [(e["subjectId"], pick(AGGRESSIVE)), (e["actorId"], pick(UNSAFE_REPLY))]
            if "payment-failed" in kinds:
                lines += [(buyer, pick(FAKE_PAY)), (seller, pick(FAKE_PAY_REPLY))]
            if feedback and condition_gap(feedback["listedCondition"], feedback["receivedCondition"]) > 0:
                lines.append((buyer, pick(CONDITION_COMPLAINT)))
            elif "exchange-completed" in kinds:
                lines.append((buyer, pick(HONEST_WRAP)))
        messages[cid] = [{"id": f"{cid}-m{i + 1:02d}", "conversationId": cid, "senderId": sender,
                          "text": _sentence(text.format(**fill)), "createdAt": start + i * 1_800_000, "demo": True}
                         for i, (sender, text) in enumerate(lines)]
    return {"listings": listings, "messages": messages, "conversations": conversations}
