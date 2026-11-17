from copy import deepcopy
import pytest

from ml.demo import furniture
from ml.preference_model import PreferenceModel
from ml.recommendation_ranker import Constraints, rank_furniture


def test_hard_filters_and_no_input_mutation():
    a, b = furniture()
    items = [a, {**b, "price": 400}, {**a, "id": "own", "ownerId": "student"},
             {**a, "id": "sold", "status": "sold"}, {**a, "id": "reserved", "status": "reserved"},
             {**a, "id": "missing", "price": None}, {**a, "id": "blocked", "ownerId": "blocked"},
             {**a, "id": "far", "area": "North Davis"}, {**a, "id": "bed", "category": "Beds"}]
    before = deepcopy(items)
    c = Constraints("student", max_price=100, category="Seating", area="Central Davis", blocked_owner_ids=("blocked",))
    result = rank_furniture(PreferenceModel.initial(2), items, c)
    assert [r["id"] for r in result] == [a["id"]]
    assert items == before
    assert rank_furniture(PreferenceModel.initial(), [], c) == []


def test_cold_start_diversifies_categories_and_handles_one_item():
    a, b = furniture()
    b = {**b, "category": "Lighting"}
    result = rank_furniture([0.] * 13, [a, {**a, "id": "second"}, b], Constraints("student"))
    assert len({r["category"] for r in result[:2]}) == 2
    assert len(rank_furniture(PreferenceModel.initial(), [a, a], Constraints("student"))) == 1


@pytest.mark.parametrize("kwargs", [{"user_id": ""}, {"user_id": "u", "max_price": -1}, {"user_id": "u", "category": "wrong"}, {"user_id": "u", "area": "private address"}])
def test_invalid_constraints(kwargs):
    with pytest.raises(ValueError):
        Constraints(**kwargs)
