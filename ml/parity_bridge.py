"""Local JSON stdin/stdout adapter for integration tests; not an HTTP service."""

import json
import sys
from .preference_model import PreferenceModel


def main():
    payload = json.load(sys.stdin)
    model = PreferenceModel.from_state(payload["state"])
    before = model.predict(payload["xA"], payload["xB"])
    after = model.update(payload["xA"], payload["xB"], payload["choice"])
    print(json.dumps({"prediction": before, "state": after.to_state()}, allow_nan=False))


if __name__ == "__main__":
    main()
