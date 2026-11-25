import json
from dataclasses import replace
import pytest

from ml.demo import furniture, synthetic_records
from ml.feature_encoder import encode
from ml.preference_model import PreferenceModel
from ml.pairwise_training import Trainer
from ml.recommendation_ranker import Constraints, rank_furniture


def test_probability_update_skip_and_convergence():
    a, b = [encode(i, 2) for i in furniture()]
    state = PreferenceModel.initial(2)
    assert state.predict(a, a) == .5
    assert state.predict(a, b) == .5
    assert state.update(a, b, "selectedA").predict(a, b) > .5
    assert state.update(a, b, "selectedB").predict(a, b) < .5
    assert state.update(a, b, "skip") == state
    for _ in range(200):
        state = state.update(a, b, "selectedA")
    assert state.predict(a, b) > .95
    assert state.interaction_count == 200


def test_two_style_preferences_are_isolated_and_restorable():
    trainer = Trainer(2).fit(synthetic_records())
    alice, bob = trainer.models["student-a"], trainer.models["student-b"]
    a, b = furniture()
    assert alice.weights != bob.weights
    assert alice.predict(encode(a, 2), encode(b, 2)) > .9
    assert bob.predict(encode(a, 2), encode(b, 2)) < .1
    before = bob.to_state()
    alice = alice.update(encode(a, 2), encode(b, 2), "selectedA")
    assert bob.to_state() == before
    assert rank_furniture(alice, [a, b], Constraints("student-a"))[0]["id"] == a["id"]
    assert rank_furniture(bob, [a, b], Constraints("student-b"))[0]["id"] == b["id"]
    assert PreferenceModel.from_state(json.loads(json.dumps(alice.to_state()))) == alice


def test_shape_schema_config_and_numeric_validation():
    state = PreferenceModel.initial()
    for invalid in [[], [float("nan")] * 13, [float("inf")] * 13, [True] * 13, [1.1] * 13]:
        with pytest.raises(ValueError):
            state.predict(invalid, [0.] * 13)
    for patch in [{"feature_schema_version": 3}, {"weights": (9.,) * 13}, {"interaction_count": -1}, {"model_version": True}, {"learning_rate": 0}, {"regularization": float("nan")}]:
        with pytest.raises(ValueError):
            replace(state, **patch)
    with pytest.raises(ValueError):
        PreferenceModel.from_state({})
    with pytest.raises(ValueError):
        state.update([0.] * 13, [1.] * 13, "save")


def test_extreme_bounded_logits_and_unregularized_update():
    state = PreferenceModel((8.,) * 13, regularization=0)
    assert 0 < state.predict([0.] * 13, [1.] * 13) < .5
    state = state.update([0.] * 13, [1.] * 13, "selectedA")
    assert all(-8 <= w <= 8 for w in state.weights)
    initial = PreferenceModel.initial(regularization=0, learning_rate=.2)
    assert initial.update([1.] * 13, [0.] * 13, "selectedA").weights == (.1,) * 13
