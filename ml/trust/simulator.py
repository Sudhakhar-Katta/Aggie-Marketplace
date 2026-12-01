"""Trust simulator: fake students with known behavior profiles and the events their exchanges produce.

Deterministic per seed (mulberry32 PRNG), so a seed is a stable offline fixture. Everything is tagged
source="simulator", demo=True. There is no real data yet; this is what the score is tested against.

    python -m ml.trust.simulator --seed 3 --output ml/artifacts/trust/sim-seed-3.json
"""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from dataclasses import dataclass, replace
from pathlib import Path

from .events import CONDITIONS, RECEIVED_CONDITIONS, USER_REPORT_REASONS

PROFILES = ("honest", "overgrader", "no-show", "fake-payer", "pickup-haggler", "aggressive")
# The behavior each bad-actor profile should be caught for.
PROFILE_BEHAVIOR = {
    "overgrader": "overgrading",
    "no-show": "no-show",
    "fake-payer": "fake-payment",
    "pickup-haggler": "pickup-price-change",
    "aggressive": "aggressive",
}


@dataclass(frozen=True)
class ProfileRates:
    """Per-exchange probabilities. Honest students aren't perfect: they occasionally miss a meetup or misjudge condition."""
    sell_share: float      # share of exchanges where this person sells
    no_show: float
    fake_payment: float    # as buyer
    overgrade: float       # as seller: item arrives at least one grade worse than listed
    haggle: float          # as seller: demands more than agreed at pickup
    unsafe: float          # the other person doesn't feel safe


_HONEST = ProfileRates(sell_share=0.5, no_show=0.03, fake_payment=0.003, overgrade=0.06, haggle=0.02, unsafe=0.01)
PROFILE_RATES = {
    "honest": _HONEST,
    "overgrader": replace(_HONEST, sell_share=0.85, overgrade=0.65),
    "no-show": replace(_HONEST, no_show=0.45),
    "fake-payer": replace(_HONEST, sell_share=0.15, fake_payment=0.4),
    "pickup-haggler": replace(_HONEST, sell_share=0.85, haggle=0.55),
    "aggressive": replace(_HONEST, unsafe=0.45, haggle=0.08),
}
# Default mix: 70% honest, 6% each of five bad-actor types.
DEFAULT_MIX = {"honest": 0.7, "overgrader": 0.06, "no-show": 0.06, "fake-payer": 0.06, "pickup-haggler": 0.06, "aggressive": 0.06}

DAY_MS = 86_400_000
HOUR_MS = 3_600_000
# Fixed default clock (2026-11-01 UTC) so the default simulation is identical on every machine.
SIM_EPOCH = 1793491200000
PRICES = (0, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 120, 150, 200, 400)

NOTES = {
    "condition-misrepresented": ["Listed as like new but the legs were wobbly and there was a big stain.", "Photos hid a crack across the top.", "Drawer was broken, not mentioned anywhere."],
    "no-show": ["Waited 30 minutes at the MU and they never came or replied.", "Confirmed an hour before, then stopped answering.", "Didn't show up and blocked me."],
    "fake-payment": ["Sent a screenshot of a payment that never arrived.", "Payment was reversed the next day.", "Venmo request showed paid but nothing came through."],
    "price-changed-at-pickup": ["We agreed on a price in chat, then they wanted more when I got there.", "Said someone else offered more, so I had to pay extra.", "Added a surprise 'moving fee' at pickup."],
    "aggressive": ["Got angry and yelled when I asked about a scratch.", "Stood too close and wouldn't let me leave until I paid.", "Swore at me in the parking lot."],
}

_MASK = 0xFFFFFFFF


def rng(seed: int):
    """mulberry32: small, fast, seeded PRNG returning floats in [0, 1)."""
    state = seed & _MASK

    def next_float() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & _MASK
        t = state
        t = ((t ^ (t >> 15)) * (t | 1)) & _MASK
        t = (t ^ ((t + (((t ^ (t >> 7)) * (t | 61)) & _MASK)) & _MASK)) & _MASK
        return ((t ^ (t >> 14)) & _MASK) / 4294967296

    return next_float


def _round(value: float) -> int:
    return math.floor(value + 0.5)


def simulate(seed: int = 1, users: int = 200, days: int = 120, now: int = SIM_EPOCH, mix: dict | None = None,
             rates: dict | None = None, false_report_rate: float = 0.015) -> dict:
    """Generate a deterministic population and its event history: {"meta", "users", "events"}."""
    mix = mix or DEFAULT_MIX
    rates = rates or PROFILE_RATES
    random = rng(seed)

    def chance(p: float) -> bool:
        return random() < p

    def between(low: float, high: float) -> float:
        return low + random() * (high - low)

    def pick(items):
        return items[math.floor(random() * len(items))]

    # Profiles: exact counts from the mix (largest remainder), then shuffled.
    counts = [{"profile": p, "exact": mix[p] * users, "n": math.floor(mix[p] * users)} for p in PROFILES]
    leftover = users - sum(c["n"] for c in counts)
    for item in sorted(counts, key=lambda c: c["exact"] - c["n"], reverse=True)[:max(0, leftover)]:
        item["n"] += 1
    profiles = [c["profile"] for c in counts for _ in range(c["n"])]
    for i in range(len(profiles) - 1, 0, -1):
        j = math.floor(random() * (i + 1))
        profiles[i], profiles[j] = profiles[j], profiles[i]

    width = max(3, len(str(users)))
    people = []
    for index, profile in enumerate(profiles):
        # Some honest students are new too, so a young account alone isn't proof of anything.
        young = chance(0.15 if profile == "honest" else 0.35)
        age_days = between(1, 21) if young else between(21, 400)
        number = str(index + 1).zfill(width)
        people.append({"uid": f"sim-user-{number}", "displayName": f"Simulated student {number}", "profile": profile,
                       "createdAt": _round(now - age_days * DAY_MS), "demo": True})

    events: list[dict] = []
    exchange_count = 0

    def add(event: dict) -> None:
        events.append({**event, "id": f"sim-{seed}-e{str(len(events) + 1).zfill(6)}", "source": "simulator", "demo": True})

    def report(subject, actor, role, reason, base):
        note = pick(NOTES[reason])
        created = min(now, base["createdAt"] + _round(between(1, 48) * HOUR_MS))
        add({"type": "user-report", "subjectId": subject["uid"], "actorId": actor["uid"], "role": role, "reason": reason,
             "note": note, **base, "createdAt": created})

    for user in people:
        young = now - user["createdAt"] < 21 * DAY_MS
        exchanges = 1 + math.floor(random() * 3) if young else 2 + math.floor(random() * 7)
        for _ in range(exchanges):
            other = pick(people)
            while other["uid"] == user["uid"]:
                other = pick(people)
            user_sells = chance(rates[user["profile"]].sell_share)
            seller, buyer = (user, other) if user_sells else (other, user)
            s, b = rates[seller["profile"]], rates[buyer["profile"]]
            start = max(seller["createdAt"], buyer["createdAt"], now - days * DAY_MS)
            created_at = _round(between(start, now - HOUR_MS))
            exchange_count += 1
            xid = f"sim-{seed}-x{str(exchange_count).zfill(5)}"
            base = {"conversationId": xid, "listingId": f"{xid}-listing", "createdAt": created_at}
            agreed = pick(PRICES)

            # 1. Does everyone show up?
            seller_no_show = chance(s.no_show)
            buyer_no_show = not seller_no_show and chance(b.no_show)
            if seller_no_show or buyer_no_show:
                absent, waiting, role = (seller, buyer, "seller") if seller_no_show else (buyer, seller, "buyer")
                add({"type": "no-show", "subjectId": absent["uid"], "actorId": waiting["uid"], "role": role, **base})
                if chance(0.5):
                    report(absent, waiting, role, "no-show", base)
                continue

            # 2. In person: each side may answer "did you feel safe?" about the other.
            for subject, actor, role in ((seller, buyer, "seller"), (buyer, seller, "buyer")):
                unsafe = chance(rates[subject["profile"]].unsafe)
                answered = chance(0.7)
                if answered or unsafe:
                    add({"type": "safety-feedback", "subjectId": subject["uid"], "actorId": actor["uid"], "role": role,
                         "feltSafe": not unsafe, **base})
                if unsafe and chance(0.5):
                    report(subject, actor, role, "aggressive", base)

            # 3. Price raised at pickup? Some buyers walk away, some pay.
            final = agreed
            if agreed > 0 and chance(s.haggle):
                demanded = _round(agreed * between(1.15, 1.6))
                add({"type": "price-change-at-pickup", "subjectId": seller["uid"], "actorId": buyer["uid"], "role": "seller",
                     "agreedPrice": agreed, "demandedPrice": demanded, **base})
                if chance(0.4):
                    report(seller, buyer, "seller", "price-changed-at-pickup", base)
                if chance(0.5):
                    continue
                final = demanded

            # 4. Payment.
            if final > 0 and chance(b.fake_payment):
                add({"type": "payment-failed", "subjectId": buyer["uid"], "actorId": seller["uid"], "role": "buyer", **base})
                if chance(0.6):
                    report(buyer, seller, "buyer", "fake-payment", base)
                continue

            # 5. Completed: both sides get credit for the exchange.
            for subject, actor, role in ((seller, buyer, "seller"), (buyer, seller, "buyer")):
                add({"type": "exchange-completed", "subjectId": subject["uid"], "actorId": actor["uid"], "role": role,
                     "agreedPrice": agreed, "finalPrice": final, **base})

            # 6. Buyer rates the condition.
            listed = pick(CONDITIONS)
            gap = (1 if chance(0.75) else 2) if chance(s.overgrade) else 0
            listed_index = RECEIVED_CONDITIONS.index(listed)
            gap = min(gap, len(RECEIVED_CONDITIONS) - 1 - listed_index)
            rated = chance(0.75)
            if rated or gap > 1:
                add({"type": "condition-feedback", "subjectId": seller["uid"], "actorId": buyer["uid"], "role": "seller",
                     "listedCondition": listed, "receivedCondition": RECEIVED_CONDITIONS[listed_index + gap], **base})
            if gap > 0 and chance(0.35):
                report(seller, buyer, "seller", "condition-misrepresented", base)

            # 7. Noise: a groundless report about either side.
            for subject, actor, role in ((seller, buyer, "seller"), (buyer, seller, "buyer")):
                if chance(false_report_rate):
                    report(subject, actor, role, pick(list(USER_REPORT_REASONS)), base)

    events.sort(key=lambda e: (e["createdAt"], e["id"]))
    return {"meta": {"seed": seed, "users": users, "days": days, "now": now, "exchanges": exchange_count, "version": 1},
            "users": people, "events": events}


def load_simulation(path: str | Path) -> dict:
    """Read a fixture written by this module, checking its shape and demo tags."""
    sim = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(sim, dict) or sim.get("meta", {}).get("version") != 1 or not isinstance(sim.get("users"), list) or not isinstance(sim.get("events"), list):
        raise ValueError("Not a trust simulation file (expected meta.version 1, users[], events[]).")
    if any(e.get("demo") is not True for e in sim["events"]) or any(u.get("demo") is not True for u in sim["users"]):
        raise ValueError("Every simulated user and event must be tagged demo: true.")
    return sim


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Write a deterministic simulated population to a JSON fixture (offline).")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--users", type=int, default=200)
    parser.add_argument("--days", type=int, default=120)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args(argv)
    sim = simulate(seed=args.seed, users=args.users, days=args.days)
    output = args.output or Path(f"ml/artifacts/trust/sim-seed-{args.seed}.json")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(sim, indent=1), encoding="utf-8")
    print(f"Wrote {len(sim['users'])} simulated students and {len(sim['events'])} events ({sim['meta']['exchanges']} exchanges) to {output}")
    for profile, count in Counter(u["profile"] for u in sim["users"]).items():
        print(f"  {profile}: {count}")


if __name__ == "__main__":
    main()
