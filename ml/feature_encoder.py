"""Deterministic schema 1 (TypeScript parity) and explicit richer schema 2."""

from collections.abc import Mapping, Sequence
import math

CATEGORIES = ("Seating", "Desks & tables", "Beds", "Storage", "Lighting")
CONDITIONS = ("Like new", "Good", "Fair")
AREAS = ("Central Davis", "North Davis", "South Davis", "West Davis", "On campus")
MATERIALS = ("wood", "metal", "fabric", "leather", "plastic", "glass")
COLORS = ("black", "white", "brown", "gray", "beige", "blue", "green", "red")
STYLES = ("minimalist", "industrial", "modern", "traditional", "rustic", "scandinavian")
FEATURE_COUNTS = {1: 13, 2: 43}


def feature_count(version: int) -> int:
    if type(version) is not int or version not in FEATURE_COUNTS:
        raise ValueError("Unsupported feature schema; explicit migration required")
    return FEATURE_COUNTS[version]


def number(value: object, name: str, low: float, high: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite number")
    # Check bounds before float conversion so arbitrarily large JSON integers fail cleanly.
    if not low <= value <= high or not math.isfinite(value):
        raise ValueError(f"{name} must be within [{low}, {high}]")
    return float(value)


def vector(values: Sequence[float], version: int, *, weights: bool = False) -> tuple[float, ...]:
    if not isinstance(values, (list, tuple)) or len(values) != feature_count(version):
        raise ValueError("Feature vector shape does not match schema")
    return tuple(number(v, "weight" if weights else "feature", -8 if weights else 0, 8 if weights else 1) for v in values)


def _one_hot(value: object, vocab: tuple[str, ...]) -> list[float]:
    return [float(value == entry) for entry in vocab] + [float(value not in vocab)]


def encode(listing: Mapping, schema_version: int = 1) -> tuple[float, ...]:
    feature_count(schema_version)
    if not isinstance(listing, Mapping):
        raise ValueError("Listing must be an object")
    missing_price = "price" not in listing
    price = 0.0 if missing_price else number(listing["price"], "price", 0, 10000)
    result = [0.0 if missing_price else min(price / 1000, 1),
              float(not missing_price and price == 0), float(missing_price)]
    result += _one_hot(listing.get("category"), CATEGORIES)
    result += _one_hot(listing.get("condition"), CONDITIONS)
    if schema_version == 2:
        for field, vocab in (("material", MATERIALS), ("color", COLORS), ("style", STYLES)):
            value = listing.get(field)
            if value is not None and not isinstance(value, str):
                raise ValueError(f"{field} must be text or missing")
            result += _one_hot(value.strip().lower() if value else None, vocab)
        dimensions = listing.get("dimensionsCm")
        if dimensions is not None and not isinstance(dimensions, Mapping):
            raise ValueError("dimensionsCm must be an object in centimeters")
        for axis in ("width", "depth", "height"):
            value = (dimensions or {}).get(axis)
            result += [0.0 if value is None else min(number(value, axis, 0, 1000) / 300, 1), float(value is None)]
        result.append(0.0 if missing_price else 1 - min(price / 1000, 1))
    return vector(result, schema_version)
