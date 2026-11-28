"""Minimal Firestore emulator client over its REST API (standard library only).

Emulator-only by design: refuses unless FIRESTORE_EMULATOR_HOST is set and the project id starts with "demo-",
the same guard as scripts/lib/env.mjs, so simulated data can never reach the real aggie-furniture-plus project.
The emulator treats "Bearer owner" as an admin token that bypasses security rules.
"""

from __future__ import annotations

import json
import os
import urllib.request
from typing import Any, Iterable

DEMO_PROJECT = "demo-aggie-furniture-plus"


def target_error(env: dict | None = None) -> str | None:
    """Why writing must not run against `env`, or None when it's safe."""
    env = os.environ if env is None else env
    if not env.get("FIRESTORE_EMULATOR_HOST"):
        return "FIRESTORE_EMULATOR_HOST is not set. Trust seeding only runs against the local Firestore emulator."
    project = project_id(env)
    if not project.startswith("demo-"):
        return f'Project "{project}" is not a demo- project. Seeding never writes to a real Firebase project.'
    return None


def project_id(env: dict | None = None) -> str:
    env = os.environ if env is None else env
    return env.get("SEED_PROJECT_ID") or env.get("GCLOUD_PROJECT") or env.get("NEXT_PUBLIC_FIREBASE_PROJECT_ID") or DEMO_PROJECT


def encode_value(value: Any) -> dict:
    """Python value -> Firestore REST Value."""
    if value is None:
        return {"nullValue": None}
    if isinstance(value, bool):
        return {"booleanValue": value}
    if isinstance(value, int):
        return {"integerValue": str(value)}
    if isinstance(value, float):
        return {"doubleValue": value}
    if isinstance(value, str):
        return {"stringValue": value}
    if isinstance(value, (list, tuple)):
        return {"arrayValue": {"values": [encode_value(v) for v in value]}}
    if isinstance(value, dict):
        return {"mapValue": {"fields": {k: encode_value(v) for k, v in value.items()}}}
    raise TypeError(f"Can't store {type(value).__name__} in Firestore.")


def decode_value(value: dict) -> Any:
    """Firestore REST Value -> Python value."""
    (kind, inner), = value.items()
    if kind == "integerValue":
        return int(inner)
    if kind == "arrayValue":
        return [decode_value(v) for v in inner.get("values", [])]
    if kind == "mapValue":
        return {k: decode_value(v) for k, v in inner.get("fields", {}).items()}
    return inner


class EmulatorFirestore:
    def __init__(self, env: dict | None = None):
        problem = target_error(env)
        if problem:
            raise RuntimeError(problem)
        env = os.environ if env is None else env
        self.project = project_id(env)
        self.root = f"projects/{self.project}/databases/(default)/documents"
        self.base = f"http://{env['FIRESTORE_EMULATOR_HOST']}/v1/{self.root}"

    def _post(self, suffix: str, body: dict) -> Any:
        request = urllib.request.Request(self.base + suffix, data=json.dumps(body).encode(), method="POST",
                                         headers={"Content-Type": "application/json", "Authorization": "Bearer owner"})
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read() or b"null")

    def commit(self, writes: list[dict], chunk: int = 400) -> None:
        for i in range(0, len(writes), chunk):
            self._post(":commit", {"writes": writes[i:i + chunk]})

    def set_many(self, docs: Iterable[tuple[str, dict]]) -> int:
        writes = [{"update": {"name": f"{self.root}/{path}", "fields": {k: encode_value(v) for k, v in data.items()}}} for path, data in docs]
        self.commit(writes)
        return len(writes)

    def find_names(self, collection: str, field: str, value: Any, all_descendants: bool = False) -> list[str]:
        """Full document names in `collection` (or every collection with that id, if all_descendants) where field == value."""
        rows = self._post(":runQuery", {"structuredQuery": {
            "from": [{"collectionId": collection, "allDescendants": all_descendants}],
            "where": {"fieldFilter": {"field": {"fieldPath": field}, "op": "EQUAL", "value": encode_value(value)}},
            "select": {"fields": [{"fieldPath": "__name__"}]},
        }})
        return [row["document"]["name"] for row in rows or [] if "document" in row]

    def get(self, path: str) -> dict | None:
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{self.base}/{path}", headers={"Authorization": "Bearer owner"}), timeout=30) as response:
                doc = json.loads(response.read())
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            raise
        return {k: decode_value(v) for k, v in doc.get("fields", {}).items()}

    def delete_names(self, names: list[str]) -> int:
        self.commit([{"delete": name} for name in names])
        return len(names)
