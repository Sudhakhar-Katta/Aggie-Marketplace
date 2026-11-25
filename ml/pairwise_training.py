"""Validated event replay and local checkpoints. Firestore remains the live authority."""

from collections.abc import Iterable, Mapping
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
import hashlib
import json
import os
import tempfile

from .feature_encoder import number, vector
from .preference_model import PreferenceModel


def identifier(value: object, field: str) -> str:
    if not isinstance(value, str) or not value.strip() or len(value) > 128:
        raise ValueError(f"{field} must be a nonempty pseudonymous identifier, max 128 chars")
    return value


@dataclass(frozen=True)
class Comparison:
    user_id: str
    event_id: str
    timestamp: float
    schema_version: int
    x_a: tuple[float, ...]
    x_b: tuple[float, ...]
    choice: str

    def __post_init__(self):
        identifier(self.user_id, "userId")
        identifier(self.event_id, "eventId")
        object.__setattr__(self, "timestamp", number(self.timestamp, "timestamp", 0, 2**53 - 1))
        object.__setattr__(self, "x_a", vector(self.x_a, self.schema_version))
        object.__setattr__(self, "x_b", vector(self.x_b, self.schema_version))
        if self.choice not in ("selectedA", "selectedB", "skip"):
            raise ValueError("Invalid comparison choice; saves are not pairwise labels")

    def to_record(self) -> dict:
        return {"userId": self.user_id, "eventId": self.event_id, "timestamp": self.timestamp,
                "featureSchemaVersion": self.schema_version, "xA": list(self.x_a),
                "xB": list(self.x_b), "choice": self.choice}

    @classmethod
    def from_record(cls, data: Mapping):
        try:
            return cls(data["userId"], data["eventId"], data["timestamp"], data["featureSchemaVersion"],
                       data["xA"], data["xB"], data["choice"])
        except (KeyError, TypeError) as exc:
            raise ValueError("Comparison requires userId, eventId, timestamp, featureSchemaVersion, xA, xB, choice") from exc

    @property
    def key(self) -> str:
        return json.dumps([self.user_id, self.event_id], separators=(",", ":"))

    @property
    def fingerprint(self) -> str:
        return hashlib.sha256(json.dumps(self.to_record(), sort_keys=True, allow_nan=False).encode()).hexdigest()


def chronological(records: Iterable[Comparison]) -> list[Comparison]:
    unique = {}
    for record in records:
        if not isinstance(record, Comparison):
            raise ValueError("Expected validated Comparison records")
        if record.key in unique and unique[record.key].fingerprint != record.fingerprint:
            raise ValueError("Conflicting duplicate event")
        unique[record.key] = record
    return sorted(unique.values(), key=lambda r: (r.timestamp, r.user_id, r.event_id))


def chronological_split(records: Iterable[Comparison], train_fraction: float = .7):
    number(train_fraction, "train fraction", .01, .99)
    ordered = chronological(records)
    if len(ordered) < 2:
        raise ValueError("Need at least two distinct events to evaluate")
    cutoff = ordered[min(len(ordered) - 1, max(1, int(len(ordered) * train_fraction)))].timestamp
    train = [r for r in ordered if r.timestamp < cutoff]
    test = [r for r in ordered if r.timestamp >= cutoff]
    if not train or not test:
        raise ValueError("Need distinct timestamps on both sides of the cutoff")
    return train, test


class Trainer:
    """Single-writer local replay. Retries are deduplicated across checkpoint resumes."""

    def __init__(self, schema_version: int = 1, learning_rate: float = .15, regularization: float = .01):
        PreferenceModel.initial(schema_version, learning_rate=learning_rate, regularization=regularization)
        self.schema_version = schema_version
        self.config = {"learning_rate": learning_rate, "regularization": regularization}
        self.models: dict[str, PreferenceModel] = {}
        self.seen: dict[str, str] = {}
        self.last_timestamp = -1.0

    def model_for(self, user_id: str) -> PreferenceModel:
        identifier(user_id, "userId")
        return self.models.get(user_id) or PreferenceModel.initial(self.schema_version, **self.config)

    def ingest(self, event: Comparison) -> bool:
        if not isinstance(event, Comparison) or event.schema_version != self.schema_version:
            raise ValueError("Event schema does not match trainer; migrate explicitly")
        if event.key in self.seen:
            if self.seen[event.key] != event.fingerprint:
                raise ValueError("Conflicting duplicate event")
            return False
        if event.timestamp < self.last_timestamp:
            raise ValueError("Out-of-order incremental event; replay from a clean checkpoint")
        updated = self.model_for(event.user_id).update(event.x_a, event.x_b, event.choice)
        self.models[event.user_id] = updated
        self.seen[event.key] = event.fingerprint
        self.last_timestamp = event.timestamp
        return True

    def fit(self, records: Iterable[Comparison]):
        for event in chronological(records):
            self.ingest(event)
        return self

    def save(self, path: str | Path):
        """Atomic replacement; checkpoints include pseudonyms and must stay private."""
        payload = {"checkpointVersion": 1, "featureSchemaVersion": self.schema_version,
                   "config": self.config, "lastTimestamp": self.last_timestamp, "seen": self.seen,
                   "models": {uid: model.to_state() for uid, model in self.models.items()}}
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(dir=target.parent, prefix=".checkpoint-", suffix=".json")
        try:
            with os.fdopen(fd, "w", encoding="utf8") as stream:
                json.dump(payload, stream, allow_nan=False)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, target)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    @classmethod
    def load(cls, path: str | Path):
        try:
            data = json.loads(Path(path).read_text(encoding="utf8"))
            if data["checkpointVersion"] != 1:
                raise ValueError("Unsupported checkpoint version")
            trainer = cls(data["featureSchemaVersion"], **data["config"])
            trainer.last_timestamp = number(data["lastTimestamp"], "last timestamp", -1, 2**53 - 1)
            for uid, state in data["models"].items():
                identifier(uid, "userId")
                model = PreferenceModel.from_state(state, **trainer.config)
                if model.feature_schema_version != trainer.schema_version:
                    raise ValueError("Mixed checkpoint schemas")
                trainer.models[uid] = model
            for key, fingerprint in data["seen"].items():
                parts = json.loads(key)
                if not isinstance(parts, list) or len(parts) != 2:
                    raise ValueError("Invalid checkpoint event key")
                uid, event_id = parts
                identifier(uid, "userId")
                identifier(event_id, "eventId")
                if key != json.dumps(parts, separators=(",", ":")) or uid not in trainer.models or not isinstance(fingerprint, str) or len(fingerprint) != 64 or any(c not in "0123456789abcdef" for c in fingerprint):
                    raise ValueError("Invalid checkpoint event receipt")
                trainer.seen[key] = fingerprint
            receipt_counts = Counter(json.loads(key)[0] for key in trainer.seen)
            for uid, model in trainer.models.items():
                if model.interaction_count > receipt_counts[uid]:
                    raise ValueError("Checkpoint is missing event receipts")
            return trainer
        except (KeyError, TypeError, AttributeError) as exc:
            raise ValueError("Malformed checkpoint") from exc


def read_jsonl(path: str | Path) -> list[Comparison]:
    records = []
    with Path(path).open(encoding="utf8") as stream:
        for line_no, line in enumerate(stream, 1):
            if line.strip():
                try:
                    records.append(Comparison.from_record(json.loads(line)))
                except ValueError as exc:
                    raise ValueError(f"Invalid comparison at line {line_no}: {exc}") from exc
    return chronological(records)


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Chronological pairwise replay to a local checkpoint; never writes Firestore")
    parser.add_argument("dataset")
    parser.add_argument("checkpoint")
    parser.add_argument("--schema", type=int, choices=(1, 2), default=1)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--learning-rate", type=float)
    parser.add_argument("--regularization", type=float)
    args = parser.parse_args()
    trainer = Trainer.load(args.checkpoint) if args.resume else Trainer(args.schema, args.learning_rate if args.learning_rate is not None else .15, args.regularization if args.regularization is not None else .01)
    if trainer.schema_version != args.schema:
        parser.error("Checkpoint schema differs from --schema")
    for name in ("learning_rate", "regularization"):
        supplied = getattr(args, name)
        if args.resume and supplied is not None and supplied != trainer.config[name]:
            parser.error("Resume configuration must match the checkpoint")
    trainer.fit(read_jsonl(args.dataset)).save(args.checkpoint)
    print(json.dumps({"users": len(trainer.models), "events": len(trainer.seen),
                      "comparisonCounts": {uid: m.interaction_count for uid, m in trainer.models.items()}}))


if __name__ == "__main__":
    main()
