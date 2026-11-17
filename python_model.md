# Codex Task: Build the Python AI Preference Learning Model for Aggie Marketplace

## Objective

Build a production-ready, personalized furniture preference learning model in **Python** for Aggie Marketplace, a secondhand furniture marketplace for UC Davis students.

The model must learn each student's furniture preferences independently through head-to-head comparisons and continuously improve its predictions as students interact with the marketplace.

**The goal is to develop an actual machine learning system, not a rule-based recommendation engine or a mock AI service.**

## Phase 0 — Repository and Branch Setup

Work exclusively on the existing branch:

`feature/ai-preference-learning`

Before making changes:

1. Verify the active Git branch.
2. Preserve existing uncommitted changes.
3. Read `learning_module.md`.
4. Read `aggie-preference-learning/Learning_SKILL.md`.
5. Read `aggie-preference-learning/references/architecture.md`.
6. Read `aggie-preference-learning/references/testing.md`.
7. Read `AGENTS.md`, `SKILL.md`, and `AGGIE_DESIGN.md`.
8. Inspect the existing Next.js API, `ComparisonService`, Firestore persistence logic, and frontend integration.

Do not rewrite working functionality unnecessarily.

## Phase 1 — Research and Architecture

Use the Elephant Goldfish repository as a reference for planning and evaluation:

https://github.com/google/elephant-goldfish-model

Verify its actual functionality before adopting any workflow.

Research and choose the best lightweight ML architecture for learning from pairwise furniture comparisons.

Start with personalized online logistic regression.

Design for future integration with:

- PyTorch
- Image embeddings
- Shared global preference models
- Personalized user embeddings
- Contextual bandits

Do not introduce these more complex models into the MVP unless evaluation demonstrates a benefit.

Document the architecture before implementation.

## Phase 2 — Build the Python Model

Create a dedicated Python package in the repository:

```text
ml/
├── preference_model.py
├── feature_encoder.py
├── pairwise_training.py
├── recommendation_ranker.py
├── evaluation.py
├── requirements.txt
└── tests/
    ├── test_preference_model.py
    ├── test_feature_encoder.py
    └── test_recommendations.py
```

### A. Furniture Feature Encoder

Implement a versioned numerical feature representation supporting:

- Price and affordability
- Category
- Material
- Color
- Style
- Condition
- Dimensions

Requirements:

- Consistent normalization
- Stable categorical vocabularies
- Missing-value handling
- Fixed feature dimensions
- Compatibility with existing TypeScript feature vectors

### B. Personalized Learning Model

Each student must have an independent preference vector.

For user \(u\) and listing \(x\):

\[
s(u,x)=w_u^\top x
\]

For a comparison between listings A and B:

\[
P(A>B)=\sigma(w_u^\top(x_A-x_B))
\]

Implement the online update:

\[
w_u \leftarrow w_u+\eta(y-p)(x_A-x_B)
\]

Where:

- \(y=1\) when A is selected.
- \(y=0\) when B is selected.
- \(p\) is the predicted probability.
- \(\eta\) is a configurable learning rate.

Requirements:

- Separate weights per student
- Automatic updates after every valid choice
- Configurable learning rate and regularization
- Numerical stability
- Input shape validation
- Weight initialization
- Weight serialization and deserialization
- Feature schema versioning
- Deterministic behavior for testing

Ensure no student shares mutable personal model state with another student.

### C. Pairwise Dataset Training

Build a training pipeline that accepts comparison records containing:

- Anonymous or pseudonymous user identifier
- Listing A features
- Listing B features
- Selected listing
- Timestamp
- Feature schema version

Support:

- Training from historical comparisons
- Incremental online updates
- Chronological train/test splits
- Held-out prediction accuracy
- Log loss
- Comparison count per user
- Model checkpointing

Do not create fake preference labels from random choices and present them as real training data.

Synthetic data may be used only for tests and demonstrations.

### D. Recommendation Ranking

Implement:

`rank_furniture(user_weights, candidate_listings, constraints)`

The function should:

1. Apply hard eligibility filters.
2. Encode eligible furniture.
3. Calculate personalized scores.
4. Rank listings by predicted preference.
5. Return ranked results.

Support sensible cold-start behavior for users without comparisons.

Never recommend sold, unavailable, or ineligible listings.

### E. Independent User Learning

Implement tests with at least two simulated users.

Student A repeatedly prefers wooden minimalist furniture.

Student B repeatedly prefers black industrial furniture.

Verify that:

- Their preference weights diverge.
- Their predictions differ.
- Their recommended furniture differs.
- Updating Student A does not change Student B's weights.

## Phase 3 — Integrate With Existing Next.js Backend

Keep Next.js responsible for:

- Firebase Authentication
- Student verification
- Comparison validation
- Firestore persistence
- Duplicate event prevention
- Transactional updates
- Frontend requests

Use Python for:

- Preference prediction
- Preference weight updates
- Historical model training
- Model evaluation
- Future visual embeddings

Evaluate whether a separate FastAPI service is appropriate.

If using FastAPI:

- Keep the service private.
- Require authenticated server-to-server requests.
- Never expose secrets to the browser.
- Implement input validation and request timeouts.
- Do not keep user weights only in process memory.
- Keep Firestore as the source of truth for persistent preference state.
- Do not permit two separate systems to update the same model state without coordination.

If a separate service adds unnecessary complexity, keep Python as a standalone ML package and ensure the existing TypeScript production inference uses mathematically equivalent updates.

Document the architecture decision.

## Phase 4 — Testing

Use pytest for Python tests.

Test:

1. Pairwise probability calculations.
2. Preference weight updates.
3. Learning convergence on synthetic preferences.
4. Independent user models.
5. Feature vector dimensions.
6. Missing and invalid features.
7. Weight serialization.
8. Model schema compatibility.
9. Recommendation ranking.
10. Cold-start behavior.
11. Numerical stability.
12. TypeScript/Python prediction parity, if both implementations exist.

Execute the actual tests and report results.

Run the existing project TypeScript checks and build verification.

Use Firebase emulators for integration tests when available.

## Phase 5 — Evaluation

Create an evaluation script that measures:

- Pairwise prediction accuracy
- Log loss
- Accuracy by user interaction count
- Cold-start baseline performance
- Personalized model improvement over a non-personalized baseline

Use chronological validation where appropriate and prevent future data leakage.

Do not claim the model has achieved meaningful accuracy without actual evaluation data.

Document the limitations of synthetic-data results.

## Phase 6 — Review

Perform a final code review covering:

- Mathematical correctness
- Data leakage
- User isolation
- Model persistence
- Security
- Performance
- Error handling
- Compatibility with existing Firebase collections
- Compatibility with Next.js

Correct problems and rerun affected tests.

## Deliverables

Provide:

1. Working Python ML implementation.
2. Unit tests and evaluation scripts.
3. Integration with the existing preference learning system where justified.
4. Model architecture documentation.
5. Local setup commands.
6. A demonstration using two independent simulated students.
7. Actual test results.
8. Remaining limitations and future improvements.

## Definition of Done

The model must demonstrably learn from furniture comparisons.

After a student selects furniture A over B:

- Their preference vector changes.
- Their predicted probability for the selected furniture increases, all else equal.
- Their new preference state can be persisted and restored.
- Their future recommendations use the updated model.
- Other students' personal weights remain unchanged.

Use a clean, maintainable Python implementation.

**Do not stop after planning. Research, implement, test, evaluate, and review the complete learning model.**

Do not push, merge, or deploy without permission.