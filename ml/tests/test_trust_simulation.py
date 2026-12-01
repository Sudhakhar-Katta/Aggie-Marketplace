"""Simulator determinism and realism, evaluation metrics, held-out quality gate, preview export, emulator guard."""

import json
from collections import Counter

import pytest

from ml.trust import export_preview
from ml.trust.evaluation import evaluate, format_evaluation
from ml.trust.events import validate_trust_event
from ml.trust.firestore_emulator import decode_value, encode_value, target_error
from ml.trust.scoring import score_document
from ml.trust.seed import build_writes
from ml.trust.simulator import load_simulation, rng, simulate


def test_rng_is_deterministic_and_matches_mulberry32():
    a, b = rng(7), rng(7)
    first = [a() for _ in range(3)]
    assert first == [b() for _ in range(3)]
    assert first != [rng(8)() for _ in range(3)]
    assert all(0 <= v < 1 for v in first)
    # Reference values from the JavaScript mulberry32 the first prototype used.
    r = rng(1)
    assert [r(), r()] == [0.6270739405881613, 0.002735721180215478]


def test_simulate_is_deterministic_with_the_requested_mix():
    sim = simulate(seed=1)
    assert simulate(seed=1) == sim
    assert simulate(seed=2)["events"] != sim["events"]
    assert Counter(u["profile"] for u in sim["users"]) == {"honest": 140, "overgrader": 12, "no-show": 12, "fake-payer": 12, "pickup-haggler": 12, "aggressive": 12}
    assert len({u["uid"] for u in sim["users"]}) == 200
    assert len(simulate(seed=3, users=37)["users"]) == 37


def test_every_event_is_valid_and_demo_tagged():
    sim = simulate(seed=5)
    uids = {u["uid"] for u in sim["users"]}
    assert len(sim["events"]) > 1000
    assert len({e["id"] for e in sim["events"]}) == len(sim["events"])
    for e in sim["events"]:
        assert validate_trust_event(e) is None, e
        assert e["demo"] is True and e["source"] == "simulator"
        assert e["subjectId"] in uids and e["actorId"] in uids
        assert e["createdAt"] <= sim["meta"]["now"]
    assert all(u["demo"] is True for u in sim["users"])
    assert len({e["type"] for e in sim["events"]}) == 7


def test_bad_actors_misbehave_more_than_honest_students():
    sim = simulate(seed=6)
    profile_of = {u["uid"]: u["profile"] for u in sim["users"]}
    def rate(profile, kind):
        people = sum(1 for u in sim["users"] if u["profile"] == profile)
        return sum(1 for e in sim["events"] if e["type"] == kind and profile_of[e["subjectId"]] == profile) / people
    assert rate("no-show", "no-show") > 4 * rate("honest", "no-show")
    assert rate("fake-payer", "payment-failed") > 10 * rate("honest", "payment-failed")
    assert rate("pickup-haggler", "price-change-at-pickup") > 5 * rate("honest", "price-change-at-pickup")


def test_seed_1_results_are_stable():
    overall = evaluate(simulate(seed=1))["overall"]
    assert (overall["flagged"], overall["precision"]["hits"], overall["badActors"], overall["honestFlagRate"]["hits"]) == (46, 43, 60, 3)


def test_held_out_seeds_quality_gate():
    """Weights were tuned on seeds 1-3 only. Averages over five unseen seeds, since one 12-person group swings a lot."""
    results = [evaluate(simulate(seed=s)) for s in (11, 12, 13, 14, 15)]
    mean = lambda xs: sum(xs) / len(xs)  # noqa: E731
    assert mean([r["overall"]["recall"]["value"] for r in results]) >= 0.6
    assert mean([r["overall"]["precision"]["value"] for r in results]) >= 0.85
    assert mean([r["overall"]["honestFlagRate"]["value"] for r in results]) <= 0.05
    for i, row in enumerate(results[0]["byBehavior"]):
        assert mean([r["byBehavior"][i]["recall"]["value"] for r in results]) >= 0.4, row["profile"]


def test_evaluation_bookkeeping_and_report():
    result = evaluate(simulate(seed=1))
    o = result["overall"]
    assert o["users"] == 200 and o["badActors"] == 60
    assert o["precision"]["hits"] == o["recall"]["hits"]
    assert len(result["falsePositives"]) == o["flagged"] - o["precision"]["hits"]
    assert len(result["misses"]) == 60 - o["recall"]["hits"]
    for row in result["byBehavior"]:
        assert row["users"] == 12 and row["recall"]["hits"] <= row["flagged"] and row["detectableRecall"]["total"] <= 12
    text = format_evaluation(result)
    assert "precision" in text and "pickup-haggler" in text and "nothing is restricted automatically" in text


def test_fixture_round_trip(tmp_path):
    sim = simulate(seed=2, users=30)
    path = tmp_path / "sim.json"
    path.write_text(json.dumps(sim))
    assert load_simulation(path) == sim
    path.write_text(json.dumps({**sim, "events": [{**sim["events"][0], "demo": False}]}))
    with pytest.raises(ValueError, match="demo: true"):
        load_simulation(path)
    path.write_text("{}")
    with pytest.raises(ValueError, match="Not a trust simulation"):
        load_simulation(path)


def test_seed_writes_never_leak_ground_truth():
    writes, scores = build_writes(seed=2, users=30, now=1793491200000)
    score_docs = [doc for path, doc in writes if path.startswith("trustScores/")]
    assert len(score_docs) == len(scores) == 30
    assert all(doc["demo"] is True and "profile" not in doc for doc in score_docs)
    assert all(doc["demo"] is True for path, doc in writes)
    assert score_document(scores[0])["displayName"] == scores[0]["uid"]


def test_preview_json_is_in_sync_with_python():
    """src/lib/trust-preview.json is what /admin shows in preview. Regenerate with python -m ml.trust.export_preview."""
    assert export_preview.DEFAULT_OUTPUT.read_text(encoding="utf-8") == export_preview.render()


def test_emulator_guard_and_value_encoding():
    assert "FIRESTORE_EMULATOR_HOST" in target_error({})
    assert target_error({"FIRESTORE_EMULATOR_HOST": "127.0.0.1:8080"}) is None
    assert "not a demo- project" in target_error({"FIRESTORE_EMULATOR_HOST": "127.0.0.1:8080", "GCLOUD_PROJECT": "aggie-furniture-plus"})
    assert "not a demo- project" in target_error({"FIRESTORE_EMULATOR_HOST": "x", "NEXT_PUBLIC_FIREBASE_PROJECT_ID": "aggie-furniture-plus"})
    value = {"a": 1, "b": 1.5, "c": None, "d": [True, "x"], "e": {"f": 2}}
    assert decode_value(encode_value(value)) == value
