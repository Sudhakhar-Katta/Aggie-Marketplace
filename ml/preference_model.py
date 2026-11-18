"""Immutable online logistic regression on pairwise feature differences."""

from dataclasses import dataclass, replace
from collections.abc import Mapping, Sequence
import math

from .feature_encoder import feature_count, number, vector


def counter(value: object, name: str) -> int:
    if type(value) is not int or not 0 <= value <= 2**53 - 1:
        raise ValueError(f"Invalid {name}")
    return value


@dataclass(frozen=True)
class PreferenceModel:
    weights: tuple[float, ...]
    feature_schema_version: int = 1
    model_version: int = 0
    interaction_count: int = 0
    learning_rate: float = .15
    regularization: float = .01

    def __post_init__(self):
        object.__setattr__(self, "weights", vector(self.weights, self.feature_schema_version, weights=True))
        counter(self.model_version, "model version")
        counter(self.interaction_count, "interaction count")
        number(self.learning_rate, "learning rate", .000001, 1)
        number(self.regularization, "regularization", 0, 1)

    @classmethod
    def initial(cls, schema_version: int = 1, **config):
        return cls((0.0,) * feature_count(schema_version), feature_schema_version=schema_version, **config)

    def score(self, features: Sequence[float]) -> float:
        x = vector(features, self.feature_schema_version)
        return sum(w * v for w, v in zip(self.weights, x))

    def predict(self, a: Sequence[float], b: Sequence[float]) -> float:
        x_a = vector(a, self.feature_schema_version)
        x_b = vector(b, self.feature_schema_version)
        logit = sum(w * (a_i - b_i) for w, a_i, b_i in zip(self.weights, x_a, x_b))
        return 1 / (1 + math.exp(-max(-40, min(40, logit))))

    def update(self, a: Sequence[float], b: Sequence[float], choice: str):
        p = self.predict(a, b)
        if choice not in ("selectedA", "selectedB", "skip"):
            raise ValueError("Choice must be selectedA, selectedB or skip")
        if choice == "skip":
            return self
        y = float(choice == "selectedA")
        weights = tuple(max(-8, min(8, w + self.learning_rate * ((y - p) * (av - bv) - self.regularization * w)))
                        for w, av, bv in zip(self.weights, a, b))
        return replace(self, weights=weights, model_version=self.model_version + 1,
                       interaction_count=self.interaction_count + 1)

    def to_state(self) -> dict:
        """Firestore-compatible state. Hyperparameters live in the checkpoint envelope."""
        return {"weights": list(self.weights), "featureSchemaVersion": self.feature_schema_version,
                "modelVersion": self.model_version, "interactionCount": self.interaction_count}

    @classmethod
    def from_state(cls, state: Mapping, **config):
        if not isinstance(state, Mapping):
            raise ValueError("Model state must be an object")
        try:
            return cls(state["weights"], state["featureSchemaVersion"], state["modelVersion"],
                       state["interactionCount"], **config)
        except KeyError as exc:
            raise ValueError(f"Missing model state field: {exc}") from exc
