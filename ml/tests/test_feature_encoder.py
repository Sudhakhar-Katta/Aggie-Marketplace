import math
import pytest

from ml.feature_encoder import encode, feature_count


def test_fixed_schema_and_legacy_prefix():
    listing = {"price": 50, "category": "Seating", "condition": "Good", "material": "wood", "color": "black", "style": "minimalist", "dimensionsCm": {"width": 150}}
    assert len(encode(listing)) == 13
    assert len(encode(listing, 2)) == 43
    assert encode(listing, 2)[:13] == encode(listing)
    assert encode(listing, 2) == encode(listing, 2)
    assert encode(listing, 2)[36:42] == (.5, 0, 0, 1, 0, 1)
    assert encode(listing, 2)[-1] == .95


def test_missing_unknown_and_normalization():
    x = encode({}, 2)
    assert x[2] == 1 and x[8] == 1 and x[12] == 1
    assert x[19] == 1 and x[28] == 1 and x[35] == 1
    assert encode({"price": 10000})[0] == 1
    assert encode({"price": 0})[1] == 1
    assert encode({"material": " Wood "}, 2)[13] == 1
    assert encode({"category": "unsupported"})[8] == 1
    assert encode({"dimensions": "ambiguous 10 x 20 inches"}, 2)[36:42] == (0, 1, 0, 1, 0, 1)


@pytest.mark.parametrize("price", [-1, math.inf, math.nan, True, "25", None, 10001, 10**1000])
def test_invalid_prices(price):
    with pytest.raises(ValueError):
        encode({"price": price})


@pytest.mark.parametrize("listing", [{"material": 1}, {"style": []}, {"dimensionsCm": []}, {"dimensionsCm": {"width": -1}}, {"dimensionsCm": {"height": math.inf}}])
def test_invalid_rich_attributes(listing):
    with pytest.raises(ValueError):
        encode(listing, 2)


@pytest.mark.parametrize("schema", [0, 3, True, 1.0])
def test_explicit_schema_versions(schema):
    with pytest.raises(ValueError):
        feature_count(schema)
