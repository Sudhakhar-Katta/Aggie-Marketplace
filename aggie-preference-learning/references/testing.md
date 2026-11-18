# Acceptance and test checklist

## Pure model unit tests

- With zero weights and equal valid vectors, probability is 0.5.
- Choosing A for a distinct-feature pair increases predicted P(A); choosing B decreases it.
- A's update leaves B's weight vector unchanged.
- Skip does not alter weights or training counts.
- Sigmoid and updates remain finite for large bounded logits and normalized vectors.
- Feature length mismatch, schema mismatch, NaN/Infinity, unsupported category, and missing fields handled explicitly.
- Encode same listing twice => identical versioned features.

## Comparison/backend integration tests

- Forged user ID cannot update another user's weights.
- Malicious client-provided feature/price/status values are ignored in favor of Firestore sources.
- Duplicated idempotency key or double tap leads to exactly one persisted training update.
- Two legitimate simultaneous choices do not lose a model update (test conflict/retry strategy).
- Cannot train on sold/unavailable/missing/self-owned/ineligible items or items not belonging to issued comparison.
- Cannot submit an invalid choice or swap pair identities without validation.
- Auth and Firestore rules prohibit unauthorized private preference reads/writes.

## Pair selection/recommendation tests

- Pair members differ and comply with hard filters.
- No sold or over-budget item appears.
- Repeated pairs are avoided when enough options are available; reverse-order pair recognized.
- Left/right ordering is not permanently fixed.
- Empty inventory and one-listing inventory yield graceful UX.
- Cold-start suggestions do not depend on an untrained personalized vector being meaningful.
- Two users with opposing synthetic choices obtain different ordering on the same eligible candidates.

## UI/manual verification

- Test with two Firebase Auth accounts, select opposite styles over multiple different pairs, refresh both tabs, confirm divergent preferences persist.
- Skip and save produce expected separate effects.
- Test mobile width, keyboard access, loading state, double-click, offline/error recovery, and sold listing disappearing between display and submit.
- Record exactly which tests, lint, typecheck and builds were run and their observed results.

## Evaluation notes

Offline evaluation must keep future interactions out of earlier predictions and avoid user leakage when evaluating generalization to unseen users. Measure pairwise accuracy and log loss alongside product outcomes (detail views, saves, messages, purchases when instrumented). Synthetic results are only correctness checks, not evidence of real-world predictive quality.
