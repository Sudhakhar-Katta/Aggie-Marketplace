---
name: aggie-preference-learning
description: Implement, audit, and test personalized pairwise furniture preference learning for Aggie Marketplace. Use when building or reviewing the two-item comparison UI, Firebase swipe events, per-user online logistic learning, adaptive pair selection, or recommendation ranking.
---

# Aggie Marketplace — Preference Learning Implementation Skill

You are an engineering agent responsible for implementing and reviewing the **personalized furniture preference learning** feature in an *existing* Aggie Marketplace repository. Do not assume this project is empty or rewrite its architecture.

## Mission

Build a production-minded MVP in which a signed-in student sees two eligible furniture listings, selects a favorite or skips, and receives better personalized choices over time. **Every user has an independent preference vector**, updated after each valid comparison; model state persists in Firebase. Keep this light, explainable, and testable. No paid AI services or GPU dependencies are needed.

## Mandatory repository audit (do this first)

1. Inspect repository tree, package scripts, framework, routes, auth, Firebase SDK usage, Firestore collections/rules/indexes, listing schema, test setup, and existing swipe/search/recommendation code.
2. Read `SKILL.md`, `aggie_design.md`, and relevant design files **if present**. Honor their conventions. This skill is not permission to overwrite other skills or project instructions.
3. Identify where trusted server-side mutations run (Next.js route handlers, Firebase Cloud Functions, etc.). Never put trusted learning updates exclusively in client code.
4. Summarize what exists, what is missing, and the smallest implementation plan. Then **implement**, unless blocked by missing permissions/secrets; do not stop at a proposal.
5. Prefer existing dependencies, naming, folder layout, component library, and project APIs. Avoid unrelated refactors.

## Implementation order

**Phase A — data and shared logic**
- Define a versioned feature schema, encoder, and `PreferenceLearningService` using instructions in [references/architecture.md](references/architecture.md).
- Define backend-validated, idempotent comparison events. Treat `selectedA` and `selectedB` as pairwise training labels; `skip` is not a preference label. `save` is a distinct event and should not silently count as a pairwise win.
- Implement persistent per-user preference storage, with concurrency protection.

**Phase B — recommendations**
- Filter by availability, price cap, selected category, ownership, and location constraints before scoring.
- Add user-specific ranking and an adaptive `PairSelectionService` mixing promising, diverse, and uncertain pairs. Never show the same item twice in one pair. Avoid repeated/unavailable/sold/own listings. Counterbalance left/right positions. Handle sparse inventory.
- For new users use diverse, eligible choices and optional lightweight onboarding, not a zero-weight-only ranking.

**Phase C — UI integration**
- Reuse/extend existing swipe page. Show two accessible furniture cards with image, title, price, condition, and actions to choose A, choose B, skip, save, and view details.
- On click send authenticated event and idempotency key to trusted backend; indicate progress; recover gracefully from errors; fetch next pair. Do not prematurely claim a comparison was persisted.
- Match existing app design, including mobile layouts and keyboard accessibility.

**Phase D — verification**
- Implement automated tests described in [references/testing.md](references/testing.md).
- Run appropriate typecheck, lint, tests, and build (if practical). Fix issues caused by this change.
- Provide manual test instructions using two accounts with opposite tastes, and disclose anything that was not runnable.

## Core mathematical model

For feature vector `x` and user's weight vector `w_u`, preference score is `s(u,x) = dot(w_u,x)`.

For eligible pair A/B, define `d = x_A - x_B`, `p = sigmoid(dot(w_u,d))`, and `y = 1` if A chosen, else `0`. One online logistic update:

`w_u <- w_u + learning_rate * ((y - p) * d - regularization * w_u)`

Use numerically stable sigmoid/logits, bounded/validated features and weights, and a conservative configurable learning rate. This is **online personalization**, not training a large shared neural network. Don't infer individual visual preferences from a generic product dataset without real user signals. Keep global shared training and image embeddings as optional future interfaces, not required MVP deliverables.

## Required functional boundaries

Implement modules in the existing codebase as appropriate (names can follow repo conventions):

- `FurnitureFeatureEncoder` — stable feature shape and version, missing-value handling, typed encoding.
- `PreferenceLearningService` — predict, update, version and persist each student's independent state.
- `ComparisonService` — validate eligible pair, user identity, event type, dedupe key, and safely record event + update.
- `PairSelectionService` — eligible, reasonably diverse, nonrepetitive A/B discovery with exploitation/exploration.
- `RecommendationService` — enforce hard filters, rank with personal weights, handle cold start.
- UI integration + Firestore security rules/indexes as needed.

Refer to [references/architecture.md](references/architecture.md) for detailed contracts and failure cases.

## Safety, privacy and correctness requirements

- Treat client-supplied prices, features, availability, user IDs, or prediction scores as untrusted. Resolve authoritative listing data server-side; use Firebase auth identity.
- Ensure permissions prevent user A from reading/writing user B's private preference state and from forging comparison events as another user.
- Use transaction-safe/idempotent processing for concurrent submissions; avoid double training on retries.
- Save sufficient feature/version snapshots for reproducible training after listings change or disappear, but minimize personal data.
- Never recommend sold, unavailable, wrong-category, over-budget, out-of-range, or self-owned listings where excluded.
- Avoid systematic selection bias and overconfident claims: small numbers of swipes are noisy; show exploration and evaluate on held-out real interactions.
- No automatic paid services, model downloads, secret changes, production deployments, or destructive migrations without explicit authorization.

## Done means

1. Two signed-in users can choose different items and obtain different persisted weights/rankings.
2. A refresh/relogin retains preferences.
3. A valid comparison updates only the authenticated user's profile once.
4. A skip does not update pairwise preference weights.
5. Recommendations obey hard filters, and duplicate/invalid submissions fail safely.
6. Tests for both algorithmic logic and backend integrity pass, or failures/blockers are reported precisely.

## Agent final response format

Report: repository findings; exact files added/modified; algorithm and data flow; security rules or migration work; commands run + observed results; instructions to test with two users; limitations and next improvements. Separate completed implementation from proposed work. Never assert that something was tested when it wasn't.
