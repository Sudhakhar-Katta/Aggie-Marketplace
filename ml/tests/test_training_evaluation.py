import json
from dataclasses import replace
import pytest

from ml.demo import synthetic_records
from ml.evaluation import evaluate, metrics
from ml.pairwise_training import Comparison, Trainer, chronological_split, read_jsonl
from ml.preference_model import PreferenceModel


def test_checkpoint_resume_dedupe_and_user_isolation(tmp_path):
    records = synthetic_records(10)
    trainer = Trainer(2).fit(records[:10])
    checkpoint = tmp_path / "private" / "checkpoint.json"
    trainer.save(checkpoint)
    restored = Trainer.load(checkpoint)
    assert restored.models == trainer.models
    assert restored.ingest(records[0]) is False
    restored.fit(records[10:])
    assert restored.models == Trainer(2).fit(records).models
    assert restored.models["student-a"].weights != restored.models["student-b"].weights
    with pytest.raises(ValueError, match="Conflicting"):
        restored.ingest(replace(records[0], choice="selectedB"))
    with pytest.raises(ValueError, match="Out-of-order"):
        restored.ingest(replace(records[0], event_id="older-new-event"))
    with pytest.raises(ValueError, match="schema"):
        Trainer(1).fit(records)


def test_serialization_and_config_restoration(tmp_path):
    trainer = Trainer(2, learning_rate=.05, regularization=0).fit(synthetic_records(3))
    path = tmp_path / "model.json"
    trainer.save(path)
    restored = Trainer.load(path)
    assert restored.config == trainer.config
    assert restored.models == trainer.models
    data = json.loads(path.read_text())
    data["models"]["student-a"]["weights"][0] = float("nan")
    path.write_text(json.dumps(data))
    with pytest.raises(ValueError):
        Trainer.load(path)


def test_checkpoint_truncation_and_atomic_failure_are_safe(tmp_path, monkeypatch):
    trainer = Trainer(2).fit(synthetic_records(3))
    path = tmp_path / "model.json"
    trainer.save(path)
    original = path.read_bytes()
    import ml.pairwise_training as training
    def fail_replace(*args):
        raise OSError("simulated disk failure")
    monkeypatch.setattr(training.os, "replace", fail_replace)
    with pytest.raises(OSError):
        trainer.save(path)
    assert path.read_bytes() == original
    assert list(tmp_path.glob('.checkpoint-*')) == []
    truncated = json.loads(original)
    truncated["seen"] = {}
    path.write_text(json.dumps(truncated))
    with pytest.raises(ValueError, match="missing event receipts"):
        Trainer.load(path)


def test_records_and_jsonl_snapshots_are_validated(tmp_path):
    event = synthetic_records(1)[0]
    assert Comparison.from_record(event.to_record()) == event
    with pytest.raises(ValueError):
        Comparison.from_record({})
    with pytest.raises(ValueError):
        replace(event, choice="save")
    with pytest.raises(ValueError):
        replace(event, timestamp=float("nan"))
    path = tmp_path / "events.jsonl"
    path.write_text(json.dumps(event.to_record()) + "\n" + json.dumps(event.to_record()) + "\n")
    assert read_jsonl(path) == [event]
    path.write_text('{"missing":true}\n')
    with pytest.raises(ValueError, match="line 1"):
        read_jsonl(path)


def test_chronology_ties_and_no_future_leakage():
    records = synthetic_records(20)
    train, test = chronological_split(list(reversed(records)))
    assert max(r.timestamp for r in train) < min(r.timestamp for r in test)
    tied = [replace(r, timestamp=i // 4) for i, r in enumerate(records)]
    past, future = chronological_split(tied, .71)
    assert max(r.timestamp for r in past) < min(r.timestamp for r in future)
    with pytest.raises(ValueError):
        chronological_split([replace(r, timestamp=1) for r in records])
    first = evaluate(records)
    changed = [replace(r, choice="selectedB" if r.choice == "selectedA" else "selectedA") if r.timestamp >= first["cutoffTimestamp"] else r for r in records]
    second = evaluate(changed)
    assert first["trainingComparisonCounts"] == second["trainingComparisonCounts"]
    assert first["frozenHeldOut"]["accuracy"] > second["frozenHeldOut"]["accuracy"]


def test_evaluation_baselines_cold_users_skips_and_counts():
    records = synthetic_records(40)
    report = evaluate(records)
    assert report["frozenHeldOut"]["accuracy"] == 1
    assert report["frozenHeldOut"]["logLoss"] < report["coldStartBaseline"]["logLoss"]
    assert report["coldStartBaseline"]["accuracy"] == .5
    assert sum(m["count"] for m in report["prequentialByPriorInteractionCount"].values()) == report["frozenHeldOut"]["count"]
    assert report["accuracyGainVsGlobal"] > 0
    unseen = [replace(r, user_id=f"new-{r.user_id}") if i >= 56 else r for i, r in enumerate(records)]
    assert evaluate(unseen)["unseenUsersFrozen"]["accuracy"] == .5
    skips = [replace(r, choice="skip") for r in records]
    assert evaluate(skips)["frozenHeldOut"]["accuracy"] is None
    assert evaluate(skips)["skippedEvents"] == len(records)
    assert metrics([])["logLoss"] is None
    assert metrics([(1, 0)])["logLoss"] > 30
