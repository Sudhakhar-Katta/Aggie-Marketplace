"""Deterministic synthetic demonstration; never represents real student data."""

import argparse
import json
from pathlib import Path

from .evaluation import evaluate
from .feature_encoder import encode
from .pairwise_training import Comparison, Trainer
from .recommendation_ranker import Constraints, rank_furniture


def furniture():
    common = {"ownerId": "synthetic-seller", "category": "Seating", "condition": "Good",
              "price": 50, "area": "Central Davis", "status": "available", "createdAt": 1,
              "dimensionsCm": {"width": 60, "depth": 60, "height": 80}}
    return [{**common, "id": "wood-minimalist", "material": "wood", "color": "brown", "style": "minimalist"},
            {**common, "id": "black-industrial", "material": "metal", "color": "black", "style": "industrial"}]


def synthetic_records(rounds: int = 40) -> list[Comparison]:
    a, b = furniture()
    records = []
    for i in range(rounds):
        # Alternate position so neither synthetic label means 'always select left'.
        left, right = (a, b) if i % 2 == 0 else (b, a)
        for offset, (uid, preferred) in enumerate((("student-a", a["id"]), ("student-b", b["id"]))):
            records.append(Comparison(uid, f"synthetic-{i}", i * 2 + offset, 2,
                                      encode(left, 2), encode(right, 2),
                                      "selectedA" if left["id"] == preferred else "selectedB"))
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()
    records = synthetic_records()
    trainer = Trainer(2).fit(records)
    a, b = furniture()
    summary = {"dataSource": "SYNTHETIC deterministic style choices; no real students",
               "students": {uid: {"comparisons": model.interaction_count,
                                   "probabilityWoodOverIndustrial": model.predict(encode(a, 2), encode(b, 2)),
                                   "topRecommendation": rank_furniture(model, [a, b], Constraints(uid))[0]["id"]}
                            for uid, model in trainer.models.items()},
               "evaluation": evaluate(records)}
    if args.output_dir:
        args.output_dir.mkdir(parents=True, exist_ok=True)
        trainer.save(args.output_dir / "checkpoint.json")
        (args.output_dir / "comparisons.jsonl").write_text("".join(json.dumps(r.to_record()) + "\n" for r in records), encoding="utf8")
        (args.output_dir / "evaluation.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf8")
    print(json.dumps(summary, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
