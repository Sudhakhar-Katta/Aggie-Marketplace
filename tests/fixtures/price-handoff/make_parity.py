"""Writes Python's exact outputs for made-up inputs, so the TypeScript port can be checked against them.

Usage: python3 -I -B make_parity.py <folder> parity.json
<folder> holds a copy of the hand-off (feature_record.py, features.py, prompts/) plus claude_pricing.py
(excerpt A after "import feature_record as fr" and "import features") and run_benchmark.py (excerpts B and C
after "import json", "import pathlib" and HERE = pathlib.Path(__file__).parent), as in supplement/README.md.
Only made-up inputs. No listing text, photo or price of a real item.
"""
import hashlib
import json
import math
import sys

sys.path.insert(0, sys.argv[1])
import claude_pricing as cp  # noqa: E402
import feature_record as fr  # noqa: E402
import features  # noqa: E402
import run_benchmark as rb  # noqa: E402

D = json.dumps  # Python's defaults, as the pricing message uses
out = {"generated_by": "python3 " + sys.version.split()[0]}

# Whitespace that str.strip() removes, as code points.
out["python_whitespace"] = [ord(c) for c in map(chr, range(0x110000)) if c.isspace()]

# ---- features.py ----
T2_INPUTS = [
    ("Grey three seat sofa", "Barely used couch, about 3 years old. Pickup only."),
    ('Desk {with} "quotes"', "Line one\nLine two — café ✓ {{TITLE}} $5 \\ backslash\n\n<title>\nnot a tag</title>"),
    ("  padded title  ", "\tTabs and spaces around\n"),
]
out["t2_prompt"] = [{"title": t, "description": d, "prompt": features.t2_prompt(t, d)} for t, d in T2_INPUTS]

FULL = {"item_type": "sofa", "sub_type": "three_seat_sofa", "piece_count": 1, "size_class": "large",
        "stated_material": ["fabric"], "stated_condition": "like_new", "brand": "ikea",
        "assembly_required": "no", "age_years": 3}


def with_(**change):
    row = dict(FULL)
    row.update(change)
    return D(row)


CHECK_REPLIES = [
    D(FULL),
    "Here you go:\n```json\n" + D(FULL) + "\n```\nThanks",
    with_(piece_count=2.0), '{"piece_count": 1E0}', '{"piece_count": -0}', '{"piece_count": 0}', '{"piece_count": 31}',
    '{"piece_count": 30}', '{"piece_count": true}', '{"piece_count": "2"}',
    with_(age_years=3.0), with_(age_years=2.5), with_(age_years=0), '{"age_years": 0.0}', '{"age_years": -0.0}',
    '{"age_years": -0}', '{"age_years": 100}', '{"age_years": 100.0}', '{"age_years": 101}', '{"age_years": -1}',
    '{"age_years": 1e-05}', '{"age_years": 12.50}', '{"age_years": 1e400}', '{"age_years": true}', '{"age_years": null}',
    '{"age_years": 1e2}', '{"age_years": 99.99999999999999}',
    with_(item_type="couch"), with_(stated_material="fabric"), with_(stated_material=["fabric", "velvet"]),
    with_(stated_material=[]), with_(brand="IKEA"), with_(brand=None), with_(brand="other"),
    '{"item_type": "sofa"}', '{"item_type": "sofa", "extra": "ignored", "price": 50}',
    '{"item_type": "sofa", "item_type": "desk"}', '{"brand": "\\u0069kea"}', '﻿{"item_type": "sofa"}',
    "[1, 2]", "[{\"item_type\": \"sofa\"}]", "no json here", "", None, "{\"item_type\": \"sofa\"", "}{",
    '{"a": 1} {"b": 2}', '"just a string"', "   \n  ", '{"stated_material": ["fabric", 3]}',
    '{"assembly_required": "partial", "size_class": "twin_xl", "sub_type": "other"}',
    '{"__proto__": {"item_type": "desk"}, "constructor": 1, "item_type": "sofa"}',
]
out["check_t2"] = []
for reply in CHECK_REPLIES:
    row, reset = features.check(features.T2_FIELDS, reply)
    out["check_t2"].append({"reply": reply, "row": D(row), "reset": reset})

# Replies Python reads differently from JavaScript's JSON.parse (NaN and Infinity). Recorded, not matched.
out["check_t2_known_differences"] = []
for reply in ['{"age_years": NaN, "item_type": "sofa"}', '{"age_years": Infinity, "item_type": "sofa"}']:
    row, reset = features.check(features.T2_FIELDS, reply)
    out["check_t2_known_differences"].append({"reply": reply, "python_row": D(row), "python_reset": reset})

# ---- claude_pricing.person_part, merge and the pricing message ----
ROW = {"item_type": "sofa", "sub_type": "other", "piece_count": 1, "size_class": "unknown",
       "stated_material": [], "stated_condition": "good", "brand": "ikea", "assembly_required": "unknown",
       "age_years": 3}
rows = [ROW, dict(ROW, age_years=0), dict(ROW, age_years=0.0), dict(ROW, age_years=2.5)]
rows += [features.check(features.T2_FIELDS, r)[0] for r in (D(FULL), with_(age_years=3.0), '{"item_type": "sofa"}', "no json")]
out["person_part"] = []
for row in rows:
    part = cp.person_part(row)
    record = fr.merge("listing-1", part, fr.blank_extraction())
    out["person_part"].append({"row": D(row), "part": D(part), "record": D(record)})

APP = {"price_type": "asking price", "market_and_time": "Davis, California, December 2026"}
rb.DATASET_CONTEXT["app"] = APP
record = fr.merge("made-up-1", cp.person_part(ROW), fr.blank_extraction())
out["pricing_message"] = []
for dataset in ("benchmark", "app"):
    for with_photos in (False, True):
        message = rb.pricing_message(record, with_photos=with_photos, dataset=dataset)
        out["pricing_message"].append({
            "record": D(record), "dataset": dataset, "context": rb.DATASET_CONTEXT[dataset], "with_photos": with_photos,
            "message": message, "sha256": hashlib.sha256(message.encode()).hexdigest(),
        })
out["prompt_sha256"] = {name: hashlib.sha256(rb.prompt(name).encode()).hexdigest()
                        for name in ("pricing_agent.md", "pricing_with_photos_note.md")}

# ---- feature_record.parse_reply and validate_suggestion ----
OBJ = '{"low_usd": 55, "typical_usd": 80.0, "high_usd": 120, "reason": "A reason.", "drivers": []}'
PARSE = [
    OBJ, "```json\n" + OBJ + "\n```", "```\n" + OBJ + "\n```", "  ```json\n" + OBJ + "\n```  ", "```" + OBJ + "```",
    "```json\n" + OBJ + "\n```\n\n```json\n{}\n```", "Here: " + OBJ, OBJ + " Done.", "[1, 2]", "", None, "   ",
    '{"reason": "use ``` here"}', "```json\n{\"reason\": \"a ``` b\"}\n```", "﻿" + OBJ, "\x1c" + OBJ + "\x85",
    " " + OBJ + "　", '{"a": {"b": [1, 2.0, -0.0, 1e16, 1e-05, "\\u00e9"]}}', '{"a": 1} {"b": 2}', "```",
    "``````", "```json\n```", '{"x": 1, "x": 2}',
]
out["parse_reply"] = [{"text": t, "result": None if (v := fr.parse_reply(t)) is None else D(v)} for t in PARSE]
out["parse_reply_known_differences"] = [
    {"text": t, "python_result": D(fr.parse_reply(t)), "python_errors": len(fr.validate_suggestion(fr.parse_reply(t)))}
    for t in ('{"low_usd": 10, "typical_usd": 20, "high_usd": Infinity, "reason": "r", '
              '"drivers": [{"feature": "brand", "effect": "raises", "note": "n"}]}',
              '{"low_usd": NaN, "typical_usd": 20, "high_usd": 30, "reason": "r", '
              '"drivers": [{"feature": "brand", "effect": "raises", "note": "n"}]}')
]

GOOD = {"low_usd": 100, "typical_usd": 150, "high_usd": 220, "reason": "A reason.",
        "drivers": [{"feature": "brand", "effect": "lowers", "note": "budget brand"}]}
SUGGESTIONS = [
    GOOD, dict(GOOD, low_usd=99.5, typical_usd=150.0), dict(GOOD, low_usd=0), dict(GOOD, low_usd=-5),
    dict(GOOD, low_usd=150), dict(GOOD, high_usd=150), dict(GOOD, typical_usd="150"), dict(GOOD, low_usd=True),
    dict(GOOD, reason="  \n"), dict(GOOD, reason=5), dict(GOOD, reason=""), dict(GOOD, drivers=[]),
    dict(GOOD, drivers="brand"), dict(GOOD, drivers=[{"feature": "brand", "effect": "lowers", "note": "x", "extra": 1}]),
    dict(GOOD, drivers=[{"feature": "vibes", "effect": "raises", "note": ""}]),
    dict(GOOD, drivers=[{"feature": "brand", "effect": "doubles", "note": ""}]),
    dict(GOOD, drivers=[{"feature": "brand", "effect": "raises", "note": None}]),
    dict(GOOD, drivers=[{"feature": "brand", "effect": "raises", "note": ""}, {"feature": "age_years", "effect": "widens_range", "note": "n"}]),
    dict(GOOD, drivers=["brand"]), dict(GOOD, drivers=[{"feature": 5, "effect": "raises", "note": ""}]),
    {k: v for k, v in GOOD.items() if k != "reason"}, dict(GOOD, extra=1), [1, 2], None,
    dict(GOOD, low_usd=1e308, typical_usd=1.5e308, high_usd=1.7e308),
    dict(GOOD, drivers=[{"feature": "flags", "effect": "raises", "note": ""}]),
]
out["validate_suggestion"] = [{"suggestion": s, "valid": fr.validate_suggestion(s) == []} for s in SUGGESTIONS]

# ---- round(x, 3) and float repr ----
values = [0.0625, 0.9375, 0.1875, 0.5625, 0.3125, 0.6875, 0.8125, 0.4375, 0.49, 0.56, 0.123456, 0.0005, 0.0015,
          0.0025, 1.0005, 0.9995, 2.675, 0.7 * 0.7, 0.9 * 0.7, 1 - (1 - 0.8) * (1 - 0.5), 0.99999, 0.00049, 0.0, -0.0,
          -0.0625, -0.0015, 1.0, 0.5]
grid = [i / 20 for i in range(21)] + [0.7, 0.33, 0.97, 0.85, 0.6]
for a in grid:
    for b in grid:
        values += [1 - (1 - a) * (1 - b), a * fr.CONFLICT_PENALTY]
out["round3"] = [{"x": repr(x), "result": D(round(x, 3))} for x in values]
floats = [1.0, 0.7, 1e-05, 1e16, 1.5e16, 123456789012345680.0, 0.0001, 0.00001234, -0.0, 3.0, 100.0, 2.5, 1e22,
          1e-7, 0.1 + 0.2, 1e15, 9999999999999998.0, 1e100, 5e-324, 1.7976931348623157e308, -1.5e-10, 0.001, 12345.678,
          float("inf"), float("-inf")]
out["float_repr"] = [{"x": repr(x), "repr": D(x)} for x in floats]
out["int_repr"] = [{"x": x, "repr": D(x)} for x in (0, 1, 30, 100, -7, 2 ** 53)]
out["string_repr"] = [{"s": s, "repr": D(s)} for s in ("plain", 'q"uote', "back\\slash", "\n\r\t\b\f", "\x00\x1f\x7f",
                                                      "café", "✓", "\U0001f600", "/slash", " ")]

# ---- feature_record helpers the TypeScript port reproduces ----
out["allowed_values_text"] = {who: fr.allowed_values_text(who) for who in ("person", "photo")}
out["blank_extraction"] = D(fr.blank_extraction())

with open(sys.argv[2], "w", encoding="utf-8") as f:
    json.dump(out, f, indent=1, ensure_ascii=True)
    f.write("\n")
print("wrote", sys.argv[2], {k: (len(v) if isinstance(v, (list, dict)) else 1) for k, v in out.items()})
