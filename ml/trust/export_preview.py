"""Write the flagged simulated students to src/lib/trust-preview.json, which the /admin page shows in preview
mode (no Firebase, so no trustScores collection to read). Regenerate after changing the simulator or scoring:

    python -m ml.trust.export_preview
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .scoring import score_all, score_document
from .simulator import SIM_EPOCH, simulate

DEFAULT_OUTPUT = Path(__file__).resolve().parents[2] / "src" / "lib" / "trust-preview.json"


def preview_rows(seed: int = 1) -> list[dict]:
    sim = simulate(seed=seed, now=SIM_EPOCH)
    names = {u["uid"]: u["displayName"] for u in sim["users"]}
    return [score_document(s, names[s["uid"]]) for s in score_all(sim["users"], sim["events"], SIM_EPOCH) if s["needsReview"]]


def render(seed: int = 1) -> str:
    return json.dumps({"generatedBy": "python -m ml.trust.export_preview", "seed": seed, "scores": preview_rows(seed)}, indent=1) + "\n"


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args(argv)
    args.output.write_text(render(args.seed), encoding="utf-8")
    print(f"Wrote {len(preview_rows(args.seed))} flagged simulated students to {args.output}")


if __name__ == "__main__":
    main()
