# Python preference model: architecture and implementation plan

## Decision

Implement `ml` as a standard-library Python package. Keep Next.js as the only live
Firestore writer, responsible for Auth, verified students, issued comparisons,
eligibility, deduplication and atomic model updates. Python performs prediction,
online updates, historical replay, checkpointing and offline evaluation. No FastAPI
service: a second network hop inside retried transactions adds latency and a second
deployment without demonstrated predictive benefit. Python never writes Firestore.

The existing production model uses schema 1 (13 features, eta .15, L2 .01, logit
clamp +/-40, weight clamp +/-8). Python must reproduce it numerically and use the
same camelCase state serialization. Direct parity tests execute the current TS code.

Schema 2 appends stable material/color/style vocabularies, three dimensions in cm
normalized by 300 with separate missing flags, and affordability (1-capped price).
Only explicit structured attributes are encoded; free-text dimensions and images
are not guessed. Existing listings lack these attributes and Firestore rules do not
accept them. Schema 2 is usable by Python datasets/rankings/demos, not silently
activated in the existing website. No schema-1 weights or historical vectors are
padded, reset or reinterpreted. Promotion needs listing intake/rule changes and a
versioned rollout with newly captured features.

## Model and pipeline

Use per-user logistic regression on differences xA-xB. Maximize pairwise log
likelihood with configurable L2 regularization and bounded updates; skip never
trains. No intercept (it cancels in pairwise differences). Model state is immutable;
each user owns a distinct vector. Default hyperparameters match TypeScript.

Historical JSONL records include pseudonymous userId, eventId, timestamp,
featureSchemaVersion, xA, xB, choice. Firestore events already contain the feature
snapshots and choice; export tooling must add the owning UID's pseudonym and event
document ID and map createdAt to timestamp. Never re-encode changed listings for
historical training. Dedupe by (userId,eventId), rejecting conflicting payloads.
Checkpoints include models, configuration and processed event IDs, allowing safe
incremental resume. They are local artifacts, not automatically imported into live
models. Replays reject out-of-order new events and mixed schema versions.

Chronological evaluation uses one global timestamp cutoff (ties stay on one side),
trains on the past and reports frozen held-out accuracy/log loss. Also report
prequential test metrics: predict before updating on each test event, grouped by
the user's prior comparison count. A global logistic baseline uses training data
only and remains frozen; a cold baseline predicts .5. Accuracy gives .5 credit to
exact ties to avoid A-position bias. Count and exclude skips. No hyperparameter
tuning on the test partition. Do not claim unseen-user generalization from a
within-user temporal evaluation.

Ranking first filters status, ownership, blocked sellers, category, budget and area,
then scores encoded eligible items. Cold start interleaves categories by price.
Constraints are explicit, validated and independent of preference weights.

## Research reference and workflow

Verified [EGM README](https://github.com/google/elephant-goldfish-model/blob/main/README.md):
context-rich drafting, fresh-context document review, bootstrap and drift checks.
Adopt written contracts followed by implementation, tests and evidence review;
do not claim the full multi-agent Goldfish protocol was run.

[BPR](https://arxiv.org/abs/1205.2618) supports optimizing pairwise ranking objectives;
this implementation uses explicit choices and linear item features, not BPR matrix
factorization or inferred negative labels. [Joachims](https://www.cs.cornell.edu/people/tj/publications/joachims_02c.pdf)
motivates learning from relative preferences and discusses noisy behavioral signals.
No evidence yet supports adding PyTorch, image embeddings, shared user embeddings,
or a contextual bandit here. Encoder/model boundaries and versioned checkpoints
leave those possible without making them MVP dependencies.

## Implementation sequence

1. Versioned encoder and immutable model with serialization.
2. Validated pairwise records, chronological replay and atomic checkpoints.
3. Hard-filtered ranker, chronological evaluator and two-student synthetic demo.
4. Pytest unit/integration tests including live TS parity, then existing TS checks,
   build and Firebase emulator tests if runnable.
5. Review leakage, isolation, input validation, compatibility and observed results.

No push, merge, deployment, production data access or secret changes.
