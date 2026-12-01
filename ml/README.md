# Python furniture preference learning

This package learns a separate online logistic model for each student. It uses
standard-library Python (3.11+), with pytest as its only test dependency.

The live website still uses its TypeScript model inside Firebase transactions.
Python provides equivalent schema-1 inference and updates, historical replay,
local checkpoints, evaluation and a richer schema-2 model for offline use.
There is no Python web service or second Firestore writer.

## Files

| File | Responsibility |
| --- | --- |
| `feature_encoder.py` | Versioned categorical and numerical listing features |
| `preference_model.py` | Immutable weights, probabilities, updates and state serialization |
| `pairwise_training.py` | Historical JSONL, deduplication, incremental replay, checkpoints |
| `recommendation_ranker.py` | Hard filters, personalized scoring and cold-start diversity |
| `evaluation.py` | Temporal holdout, prequential metrics and baselines |
| `demo.py` | Two clearly labeled synthetic students with opposite style preferences |
| `parity_bridge.py` | Local JSON adapter for tests against Firestore updates |
| `trust/` | User trust agent: events, rule-based score, simulator with fake chats, evaluation, the Claude reviewer and chat monitor, the agent loop (`agent.py`), emulator seeding (see the root README, "User trust scoring") |
| `tests/` | Model, encoder, ranking, replay, evaluation and actual TypeScript parity tests |
| `requirements.txt`, `pytest.ini` | Test dependency and repository-scoped test configuration |

Architecture, research sources and decisions: [Python model plan](../docs/python-preference-model.md).

## Setup and run (PowerShell, from repository root)

The verified interpreter on this workstation is Python 3.13.5:

```powershell
$modelPython = 'C:\Users\satya\AppData\Local\Programs\Python\Python313\python.exe'
# Optional isolated environment for future installs:
& $modelPython -m venv ml/.venv
& ml/.venv/Scripts/python.exe -m pip install -r ml/requirements.txt
$modelPython = (Resolve-Path ml/.venv/Scripts/python.exe).Path

& $modelPython -m pytest -c ml/pytest.ini ml/tests -q
& $modelPython -m ml.demo --output-dir ml/artifacts/synthetic-demo
& $modelPython -m ml.pairwise_training ml/artifacts/synthetic-demo/comparisons.jsonl ml/artifacts/synthetic-demo/replayed.json --schema 2
# Safe retry: same events must not train again.
& $modelPython -m ml.pairwise_training ml/artifacts/synthetic-demo/comparisons.jsonl ml/artifacts/synthetic-demo/replayed.json --schema 2 --resume
& $modelPython -m ml.evaluation ml/artifacts/synthetic-demo/comparisons.jsonl --output ml/artifacts/synthetic-demo/held-out.json
```

Use an existing Python with pytest instead of creating the optional environment if
already installed. Node 22.18+ must be on PATH for parity tests (verified: 24.16.0).
Set `PREFERENCE_NODE` to an explicit Node executable if needed. The parity test fails
if Node is missing; it never silently skips compatibility verification.

Artifacts, virtualenvs and caches under `ml/` are ignored by Git. Keep real datasets
and checkpoints in a private location; they contain pseudonyms and personal weights.
The supplied demo data is deterministic and synthetic, with alternating A/B position.
It is not a dataset of real student decisions.

## Features and versions

Schema 1 has 13 features matching `src/lib/preferences.ts` in order:
price/1000 capped at 1, free flag, missing price flag, five category buckets plus
unknown, and three condition buckets plus unknown. Missing price means an absent
key; explicit null, booleans, nonfinite, negative or >$10,000 prices fail validation.
Unknown categories/conditions have explicit buckets. Ranking requires a valid price.

Schema 2 has 43 features. Its first 13 are schema 1, followed by:

- `material`: wood, metal, fabric, leather, plastic, glass, unknown.
- `color`: black, white, brown, gray, beige, blue, green, red, unknown.
- `style`: minimalist, industrial, modern, traditional, rustic, scandinavian, unknown.
- `dimensionsCm`: width, depth, height, each normalized by 300, capped at 1,
  and followed by its missing flag. Each supplied measurement must be 0–1000 cm.
- Affordability: `1 - min(price/1000, 1)`; zero if price is missing.

Rich categorical values are normalized with trim/lowercase. No text or image
attribute extraction is performed. Free-text `dimensions` remains display-only.
Schema 2 does not modify website listing forms, Firestore rules or schema-1 models.
Do not import schema-2 weights into the existing website; it explicitly rejects them.

## Model API

```python
import json
from ml import PreferenceModel, encode
from ml.recommendation_ranker import Constraints, rank_furniture

model = PreferenceModel.initial(2, learning_rate=.15, regularization=.01)
wood = {"id": "wood", "ownerId": "seller", "status": "available", "price": 50,
        "category": "Seating", "condition": "Good", "material": "wood",
        "color": "brown", "style": "minimalist", "area": "Central Davis"}
metal = {**wood, "id": "metal", "material": "metal", "color": "black", "style": "industrial"}
a, b = encode(wood, 2), encode(metal, 2)
before = model.predict(a, b)
model = model.update(a, b, "selectedA")
assert model.predict(a, b) > before
restored = PreferenceModel.from_state(json.loads(json.dumps(model.to_state())))
ranked = rank_furniture(restored, [wood, metal], Constraints("pseudonymous-student", max_price=100))
```

Default eta=.15 and regularization=.01 match TypeScript exactly. Updates optimize
pairwise logistic likelihood, subtract L2 shrinkage, clamp weights to +/-8 and logits
to +/-40. Setting regularization=0 uses the unregularized update in the task.
`skip` returns unchanged state and does not increase training counts. Saves are not
valid pairwise labels. Equal feature vectors cannot teach a distinction.

Model state uses `weights`, `featureSchemaVersion`, `modelVersion`, `interactionCount`.
It copies incoming weights into an immutable tuple. Checkpoints additionally preserve
hyperparameters, a timestamp watermark and processed event receipts. Resume rejects
different hyperparameters, conflicting duplicate events and older new events.
Checkpoint replacement is atomic, but local training assumes one writer per file.

## Historical event format and evaluation

One JSON object per line:

```text
{"userId":"pseudonym","eventId":"receipt-id","timestamp":1000,"featureSchemaVersion":1,"xA":[...13 floats...],"xB":[...13 floats...],"choice":"selectedA"}
```

Replace the illustrative arrays with actual snapshots. Choices are `selectedA`,
`selectedB` or `skip`. Timestamps use one consistent numeric unit, normally epoch
milliseconds. For exported existing Firebase events, add a pseudonym for the owning
UID, use the event document ID for eventId, and map `createdAt` to timestamp. Preserve
the recorded `xA`, `xB` and schema version. Do not label unchosen/unseen items as
disliked, reinterpret saves as wins, or re-encode edited listings for old events.

Evaluation deduplicates first, sorts by timestamp and keeps all cutoff timestamp
ties in test. It trains only on the earlier partition. Reports include:

- Frozen held-out pairwise accuracy and log loss.
- Prequential test predictions made before each subsequent online update.
- Prequential accuracy/log loss grouped by prior per-user interaction count.
- A frozen global logistic baseline fitted only on the training partition.
- An untrained .5-probability baseline, and frozen metrics for unseen users.
- Per-user training counts and improvements over the global baseline.

Exact probability ties receive .5 accuracy credit. Empty evaluation groups return
null metrics. Skips are counted but excluded from prediction metrics. Use separate
validation data for parameter tuning; do not tune on reported test outcomes. This
temporal protocol evaluates future behavior of known users, not automatically
generalization to new users. No real-user accuracy claim is supported yet.

## Firebase verification

Start the demo emulators in another terminal:

```powershell
firebase.cmd emulators:start --only auth,firestore,storage --project demo-aggie-furniture-plus
```

Java must be on PATH (this workstation has `C:\Program Files\Java\jdk-23\bin`). Then:

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
$env:PREFERENCE_PYTHON=$modelPython
node --experimental-strip-types --test tests/python-preferences.integration.test.ts
npm.cmd run test:preferences:integration
npm.cmd run test:rules
```

Run these sequentially: the rules suite clears the demo database. The Python
integration test verifies that duplicate submissions cause one Firestore update and
that Python produces the same weights from the persisted event snapshots for two
opposing students. Neither Python nor the tests writes production data.
The existing optional HTTP integration test is skipped without PREFERENCE_API_URL;
see [existing backend instructions](../docs/preference-learning.md) to enable it.

## Observed results and review

Validated on Python 3.13.5, pytest 9.0.3 and Node 24.16.0:

| Check | Actual result |
| --- | --- |
| Pytest, including actual TS encoding/prediction/update/ranking parity | 36 passed |
| Python vs persisted Firestore transaction results | 1 passed |
| Existing comparison emulator integration | 3 passed; optional HTTP case skipped |
| Existing Firestore/Storage rule suite | 10 passed |
| Existing TypeScript domain/model tests | 9 passed |
| TypeScript typecheck and production build | Passed |
| Training CLI, checkpoint resume, evaluation CLI | Executed successfully |

The synthetic demo has 80 events (40 per student), split into 56 training and 24
held-out events. Frozen synthetic accuracy=1.0, log loss=.04282; global baseline
accuracy=.5, log loss=.70116; cold baseline accuracy=.5, log loss=.69315. After all
40 updates each, P(wood > industrial) is .96950 for Student A and .03050 for Student B.
They rank different items first. These repeated, deterministic preferences make the
task easy; they are correctness evidence only and say nothing about real accuracy,
novel-item generalization, selection bias or changing student tastes.

Review addressed numeric overflow for huge JSON integers, canonical timestamps for
retry receipts, checkpoint receipt completeness, failed-write atomicity and explicit
resume configuration. A first test fixture incorrectly reused event IDs when merging
new users and was corrected; final suites above passed. Sandbox restrictions required
elevated pytest temp-directory and Firebase CLI access. No app runtime rewrite, model
downloads, paid resources, push, merge or deployment occurred. Browser tests were not
rerun in this Python-only change; the Next.js UI and live model code were preserved.

Remaining rollout work: collect real chronological comparisons, evaluate against
baselines, review retention and access for exported data, and validate rich attributes
before any schema-2 website rollout. Large histories currently load into memory and
checkpoint dedupe receipts grow with event count. Existing backend candidate/history
scaling limits and dependency advisories remain as documented in the earlier plan.
