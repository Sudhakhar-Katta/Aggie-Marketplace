import json
import os
from pathlib import Path
import shutil
import subprocess

import pytest

from ml.feature_encoder import encode
from ml.preference_model import PreferenceModel
from ml.recommendation_ranker import Constraints, rank_furniture


def test_actual_typescript_encoder_predictions_updates_and_ranking_match():
    node = os.environ.get("PREFERENCE_NODE") or shutil.which("node")
    assert node, "Node 22.18+ is required to verify TypeScript/Python parity"
    root = Path(__file__).resolve().parents[2]
    a = {"id": "a", "price": 25, "ownerId": "seller", "category": "Seating", "condition": "Good", "status": "available", "createdAt": 1}
    b = {**a, "id": "b", "price": 400, "category": "Lighting", "condition": "Like new"}
    unknown = {**a, "id": "c", "category": "Unknown", "condition": "Unknown"}
    del unknown["price"]
    cases = [
        {"a": a, "b": b, "choices": ["selectedA", "skip", "selectedB"] * 15, "items": [a, b]},
        {"a": unknown, "b": b, "choices": ["selectedB"] * 20, "items": [a, b]},
        {"a": {**a, "price": 0}, "b": {**b, "price": 10000}, "choices": ["selectedA"] * 200, "items": [a, b],
         "state": {**PreferenceModel.initial().to_state(), "weights": [8.] * 13}},
        {"a": a, "b": b, "choices": [], "items": [a, {**a, "id": "d"}, b]},
    ]
    response = subprocess.run([node, "--experimental-strip-types", "ml/tests/ts_parity.mjs"],
                              cwd=root, input=json.dumps(cases), text=True, capture_output=True, timeout=30, check=True)
    for case, actual in zip(cases, json.loads(response.stdout), strict=True):
        x_a, x_b = encode(case["a"]), encode(case["b"])
        assert list(x_a) == actual["a"] and list(x_b) == actual["b"]
        model = PreferenceModel.from_state(case["state"]) if "state" in case else PreferenceModel.initial()
        models = [model]
        for choice in case["choices"]:
            model = model.update(x_a, x_b, choice)
            models.append(model)
        for expected, actual_state, actual_probability in zip(models, actual["states"], actual["predictions"], strict=True):
            assert expected.predict(x_a, x_b) == pytest.approx(actual_probability, abs=1e-12)
            assert expected.weights == pytest.approx(actual_state["weights"], abs=1e-12)
            assert expected.interaction_count == actual_state["interactionCount"]
            assert expected.model_version == actual_state["modelVersion"]
            assert PreferenceModel.from_state(actual_state).to_state() == actual_state
        assert [i["id"] for i in rank_furniture(model, case["items"], Constraints("student"))] == actual["ranking"]
