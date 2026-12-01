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


def render(seed: int = 1, findings: list[dict] | None = None, chat_flags: list[dict] | None = None) -> str:
    """Scores are always recomputed. Findings and chat flags come only from a real Claude run
    (python -m ml.trust.agent --offline --export-preview); they're never made up here."""
    data = {"generatedBy": "python -m ml.trust.export_preview", "seed": seed, "scores": preview_rows(seed),
            "findings": findings or [], "chatFlags": chat_flags or []}
    return json.dumps(data, indent=1, ensure_ascii=False) + "\n"


def existing(path: Path = DEFAULT_OUTPUT) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def write_preview(findings: list[dict] | None = None, chat_flags: list[dict] | None = None, seed: int = 1, path: Path = DEFAULT_OUTPUT) -> None:
    """Rewrite the preview file, keeping previously exported findings/flags unless new ones are given."""
    old = existing(path)
    path.write_text(render(seed, findings if findings is not None else old.get("findings"),
                           chat_flags if chat_flags is not None else old.get("chatFlags")), encoding="utf-8")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args(argv)
    write_preview(seed=args.seed, path=args.output)
    print(f"Wrote {len(preview_rows(args.seed))} flagged simulated students to {args.output}")


if __name__ == "__main__":
    main()
