"""Measure the trust score against the simulator's ground truth.

"Flagged" = band "review" (the person appears on the moderation page). Per behavior type:
  recall    = bad actors of that type flagged AND named for that behavior / all of that type
  precision = of everyone flagged and named for that behavior, the share who really are that type
  detectableRecall = recall among only those who left any evidence of their behavior (no score can catch the rest)

    python -m ml.trust.evaluation                 # seed 1, generated in memory
    python -m ml.trust.evaluation --seed 12
    python -m ml.trust.evaluation --input ml/artifacts/trust/sim-seed-3.json
    python -m ml.trust.evaluation --json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .events import BEHAVIORS
from .scoring import DEFAULT_CONFIG, TrustConfig, score_all
from .simulator import PROFILE_BEHAVIOR, PROFILES, load_simulation, simulate


def _rate(hits: int, total: int) -> dict:
    return {"hits": hits, "total": total, "value": hits / total if total else None}


def evaluate(sim: dict, config: TrustConfig = DEFAULT_CONFIG) -> dict:
    scores = score_all(sim["users"], sim["events"], sim["meta"]["now"], config)
    profile_of = {u["uid"]: u["profile"] for u in sim["users"]}
    flagged = [s for s in scores if s["needsReview"]]
    bad = lambda uid: profile_of[uid] != "honest"  # noqa: E731
    bad_actors = sum(1 for u in sim["users"] if u["profile"] != "honest")
    honest = len(sim["users"]) - bad_actors

    by_behavior = []
    for behavior in BEHAVIORS:
        profile = next(p for p, b in PROFILE_BEHAVIOR.items() if b == behavior)
        of_type = [s for s in scores if profile_of[s["uid"]] == profile]
        named = [s for s in flagged if behavior in s["behaviors"]]
        caught = lambda s: s["needsReview"] and behavior in s["behaviors"]  # noqa: E731
        detectable = [s for s in of_type if any(sig["behavior"] == behavior for sig in s["signals"])]
        by_behavior.append({
            "behavior": behavior, "profile": profile, "users": len(of_type),
            "flagged": sum(1 for s in of_type if s["needsReview"]),
            "recall": _rate(sum(1 for s in of_type if caught(s)), len(of_type)),
            "precision": _rate(sum(1 for s in named if profile_of[s["uid"]] == profile), len(named)),
            "detectableRecall": _rate(sum(1 for s in detectable if caught(s)), len(detectable)),
        })

    bands = {p: {"ok": 0, "watch": 0, "review": 0} for p in PROFILES}
    for s in scores:
        bands[profile_of[s["uid"]]][s["band"]] += 1
    true_positives = sum(1 for s in flagged if bad(s["uid"]))
    return {
        "meta": sim["meta"],
        "overall": {
            "users": len(sim["users"]), "badActors": bad_actors, "flagged": len(flagged),
            "precision": _rate(true_positives, len(flagged)),
            "recall": _rate(true_positives, bad_actors),
            "honestFlagRate": _rate(len(flagged) - true_positives, honest),
            "watch": sum(1 for s in scores if s["band"] == "watch"),
        },
        "byBehavior": by_behavior,
        "bands": bands,
        "falsePositives": [s for s in flagged if not bad(s["uid"])],
        "misses": [{"score": s, "profile": profile_of[s["uid"]]} for s in scores if bad(s["uid"]) and not s["needsReview"]],
        "scores": scores,
    }


def _pct(rate: dict) -> str:
    return "  n/a" if rate["value"] is None else f"{round(rate['value'] * 100):>4}%"


def _cell(rate: dict) -> str:
    return f"{_pct(rate)} ({rate['hits']}/{rate['total']})"


def format_evaluation(result: dict) -> str:
    meta, overall = result["meta"], result["overall"]
    lines = [
        f"Trust score evaluation · seed {meta['seed']} · {meta['users']} simulated students · {meta['exchanges']} exchanges over {meta['days']} days",
        "",
        f"Flagged for review: {overall['flagged']}   (watch list: {overall['watch']})",
        f"Overall   precision {_cell(overall['precision'])}   recall {_cell(overall['recall'])}   honest students flagged {_cell(overall['honestFlagRate'])}",
        "",
        f"{'Behavior type':<22}{'Users':<7}{'Flagged':<9}{'Recall':<16}{'Precision':<16}Recall if detectable",
    ]
    for row in result["byBehavior"]:
        lines.append(f"{row['profile']:<22}{row['users']:<7}{row['flagged']:<9}{_cell(row['recall']):<16}{_cell(row['precision']):<16}{_cell(row['detectableRecall'])}")
    lines += ["", f"{'Bands by profile':<22}{'ok':<7}{'watch':<9}review"]
    for profile in PROFILES:
        band = result["bands"][profile]
        lines.append(f"{profile:<22}{band['ok']:<7}{band['watch']:<9}{band['review']}")
    if result["falsePositives"]:
        lines += ["", "Honest students flagged (false positives):"]
        lines += [f"  {s['uid']}  score {s['score']}  {s['reasons'][0] if s['reasons'] else ''}" for s in result["falsePositives"]]
    if result["misses"]:
        lines += ["", "Bad actors not flagged (misses):"]
        lines += [f"  {m['score']['uid']}  {m['profile']:<15} score {m['score']['score']:>3}  {m['score']['band']}  {m['score']['eventCount']} events" for m in result["misses"]]
    lines += ["", "Recall: share of each type flagged for the right behavior. Precision: of people flagged for a behavior, the share who really are that type.",
              "Recall if detectable: the same, counting only people who left any evidence of that behavior in the simulated window.",
              "Flags only queue a person for a moderator; nothing is restricted automatically."]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Score simulated students and report precision/recall per behavior type (offline).")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--users", type=int, default=200)
    parser.add_argument("--input", type=Path, help="fixture written by python -m ml.trust.simulator")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    sim = load_simulation(args.input) if args.input else simulate(seed=args.seed, users=args.users)
    result = evaluate(sim)
    if args.json:
        summary = {k: v for k, v in result.items() if k not in ("scores", "falsePositives", "misses")}
        summary["falsePositives"] = [s["uid"] for s in result["falsePositives"]]
        summary["misses"] = [{"uid": m["score"]["uid"], "profile": m["profile"], "score": m["score"]["score"]} for m in result["misses"]]
        print(json.dumps(summary, indent=2))
    else:
        print(format_evaluation(result))


if __name__ == "__main__":
    main()
