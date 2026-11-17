"""Chronological held-out and predict-before-update evaluation, with no network IO."""

import json
import math
from statistics import mean

from .pairwise_training import Comparison, Trainer, chronological_split, read_jsonl
from .preference_model import PreferenceModel


def metrics(predictions: list[tuple[float, int]]) -> dict:
    if not predictions:
        return {"count": 0, "accuracy": None, "logLoss": None}
    return {"count": len(predictions),
            "accuracy": mean(.5 if p == .5 else float((p > .5) == bool(y)) for p, y in predictions),
            "logLoss": mean(-math.log(max(1e-15, min(1 - 1e-15, p if y else 1 - p))) for p, y in predictions)}


def count_bucket(count: int) -> str:
    return "0" if count == 0 else "1-4" if count < 5 else "5-9" if count < 10 else "10-19" if count < 20 else "20+"


def evaluate(records: list[Comparison], train_fraction: float = .7, *, learning_rate=.15, regularization=.01) -> dict:
    train, test = chronological_split(records, train_fraction)
    schema = train[0].schema_version
    if any(r.schema_version != schema for r in train + test):
        raise ValueError("Evaluate each schema separately")
    trainer = Trainer(schema, learning_rate, regularization).fit(train)
    global_model = PreferenceModel.initial(schema, learning_rate=learning_rate, regularization=regularization)
    for event in train:
        global_model = global_model.update(event.x_a, event.x_b, event.choice)
    frozen, online, baseline, cold = [], [], [], []
    by_count: dict[str, list] = {}
    unseen = []
    # Immutable model instances make this copy safe; each update returns new state.
    evolving = dict(trainer.models)
    for event in test:
        if event.choice == "skip":
            continue
        model = trainer.model_for(event.user_id)
        before = evolving.get(event.user_id, model)
        y = int(event.choice == "selectedA")
        frozen.append((model.predict(event.x_a, event.x_b), y))
        online_prediction = (before.predict(event.x_a, event.x_b), y)
        online.append(online_prediction)
        by_count.setdefault(count_bucket(before.interaction_count), []).append(online_prediction)
        baseline.append((global_model.predict(event.x_a, event.x_b), y))
        cold.append((.5, y))
        if event.user_id not in trainer.models:
            unseen.append(frozen[-1])
        evolving[event.user_id] = before.update(event.x_a, event.x_b, event.choice)
    personal, shared = metrics(frozen), metrics(baseline)
    return {"featureSchemaVersion": schema, "learningRate": learning_rate, "regularization": regularization, "cutoffTimestamp": test[0].timestamp,
            "trainEvents": len(train), "testEvents": len(test),
            "skippedEvents": sum(r.choice == "skip" for r in train + test),
            "trainingComparisonCounts": {uid: m.interaction_count for uid, m in trainer.models.items()},
            "frozenHeldOut": personal, "prequential": metrics(online),
            "prequentialByPriorInteractionCount": {key: metrics(value) for key, value in sorted(by_count.items())},
            "globalTrainingOnlyBaseline": shared, "coldStartBaseline": metrics(cold),
            "unseenUsersFrozen": metrics(unseen),
            "accuracyGainVsGlobal": None if not frozen else personal["accuracy"] - shared["accuracy"],
            "logLossReductionVsGlobal": None if not frozen else shared["logLoss"] - personal["logLoss"],
            "note": "Temporal validation; .5 accuracy credit for ties. Synthetic data is not evidence of student accuracy."}


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Evaluate pseudonymous JSONL comparison snapshots chronologically")
    parser.add_argument("dataset")
    parser.add_argument("--train-fraction", type=float, default=.7)
    parser.add_argument("--output")
    parser.add_argument("--learning-rate", type=float, default=.15)
    parser.add_argument("--regularization", type=float, default=.01)
    args = parser.parse_args()
    report = evaluate(read_jsonl(args.dataset), args.train_fraction, learning_rate=args.learning_rate, regularization=args.regularization)
    result = json.dumps(report, indent=2, allow_nan=False)
    if args.output:
        from pathlib import Path
        Path(args.output).write_text(result + "\n", encoding="utf8")
    print(result)


if __name__ == "__main__":
    main()
