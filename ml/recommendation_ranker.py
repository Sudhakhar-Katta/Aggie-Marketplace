"""Hard eligibility precedes learned ranking. No purchases or implicit training."""

from dataclasses import dataclass
from collections import deque
from collections.abc import Mapping, Sequence

from .feature_encoder import AREAS, CATEGORIES, encode, number
from .preference_model import PreferenceModel


@dataclass(frozen=True)
class Constraints:
    user_id: str
    max_price: float | None = None
    category: str = "All furniture"
    area: str = ""
    blocked_owner_ids: tuple[str, ...] = ()

    def __post_init__(self):
        if not isinstance(self.user_id, str) or not self.user_id:
            raise ValueError("Authenticated or pseudonymous user_id is required")
        if self.max_price is not None:
            number(self.max_price, "budget", 0, 10000)
        if self.category not in ("All furniture", *CATEGORIES) or self.area not in ("", *AREAS):
            raise ValueError("Invalid category or pickup area")
        if not isinstance(self.blocked_owner_ids, (list, tuple)) or any(not isinstance(v, str) for v in self.blocked_owner_ids):
            raise ValueError("Invalid blocked owner IDs")
        object.__setattr__(self, "blocked_owner_ids", tuple(self.blocked_owner_ids))


def eligible(item: Mapping, constraints: Constraints) -> bool:
    try:
        price = number(item.get("price"), "price", 0, 10000)
        return (isinstance(item.get("id"), str) and bool(item["id"])
                and isinstance(item.get("ownerId"), str) and bool(item["ownerId"])
                and item.get("status") == "available"
                and item["ownerId"] != constraints.user_id
                and item["ownerId"] not in constraints.blocked_owner_ids
                and (constraints.max_price is None or price <= constraints.max_price)
                and (constraints.category == "All furniture" or item.get("category") == constraints.category)
                and (not constraints.area or item.get("area") == constraints.area))
    except (ValueError, AttributeError):
        return False


def rank_furniture(user_weights: PreferenceModel | Sequence[float], candidate_listings: Sequence[Mapping],
                   constraints: Constraints, *, schema_version: int = 1) -> list[dict]:
    """Prefer passing a model (weights + training count); raw zero vectors cold-start."""
    model = user_weights if isinstance(user_weights, PreferenceModel) else PreferenceModel(
        tuple(user_weights), feature_schema_version=schema_version,
        interaction_count=int(any(v != 0 for v in user_weights)))
    filtered, seen = [], set()
    for item in candidate_listings:
        if eligible(item, constraints) and item["id"] not in seen:
            seen.add(item["id"])
            # Validate before ranking; malformed attribute data must not enter inference.
            encode(item, model.feature_schema_version)
            filtered.append(dict(item))
    if model.interaction_count:
        return sorted(filtered, key=lambda item: (-model.score(encode(item, model.feature_schema_version)),
                                                 -number(item.get("createdAt", 0), "createdAt", 0, 2**53 - 1), item["id"]))
    groups = [deque(sorted((item for item in filtered if item.get("category") == cat),
                           key=lambda item: (item["price"], item["id"]))) for cat in CATEGORIES]
    groups.append(deque(item for item in filtered if item.get("category") not in CATEGORIES))
    ranked = []
    while any(groups):
        for group in groups:
            if group:
                ranked.append(group.popleft())
    return ranked
