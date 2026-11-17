# Architecture and implementation contracts

## Domain objects

Adapt these logical records to the actual Firebase/Firestore schema rather than creating duplicate source-of-truth collections.

**Listing**: id, owner ID, status, price, category, location, attributes, image URLs, updatedAt. Use existing trusted listing records as canonical inputs.

**Preference state**: userId (auth UID), `weights: number[]`, `featureSchemaVersion`, `modelVersion`, `interactionCount`, timestamps, optional initialization hints. A Firestore location such as `userPreferences/{uid}` is a suggestion, not a mandate.

**Comparison event**: stable idempotency key, userId, listingAId, listingBId, selectedListingId or action (`selectedA`/`selectedB`/`skip`), timestamp, applicable model/feature schema versions, and a small snapshot or version pointer of the exact encoded feature vectors. A `save` event is separate from pairwise preference training. Store no unnecessary personal attributes.

## Feature encoder

- Establish a deterministic, ordered, versioned vector (e.g. normalized price/affordability, category one-hot, material, color, style, condition, dimensions when reliable).
- Do not train from raw unbounded prices. Encode missing attributes explicitly or with documented defaults.
- Avoid interpreting numeric labels of unordered categories as ordinal. Define vocabularies and unknown bucket.
- Store numeric scales and their meaning in code. Condition on marketplace listings may be used; don't assume retail datasets supply it.
- Treat budget, category, location, availability as hard eligibility filters wherever specified. Separate these from soft preference weights.
- The same encoder and version MUST be used at update and inference. Handle feature schema changes through migration or reset with explanation, never silently misalign vectors.

## API boundaries

Prefer the project's existing backend type. Conceptual endpoints/functions:

- `GET nextComparison`: authenticated request with user constraints -> pair of full display records + server-issued stable comparison ID; pair eligibility guaranteed at time of response, validated again at submit.
- `POST submitComparison`: authenticated request `{comparisonId, choice, idempotencyKey}` -> atomic persisted result + updated preference model version. Server looks up authoritative pair and listings. A malicious client cannot choose arbitrary user IDs or submit self-invented feature vectors.
- `GET recommendations`: authenticated request with constraints -> eligible ranked listings; pagination and tie handling as needed.

If pre-issuing comparison IDs is not feasible in the existing architecture, choose an equivalent validated, idempotent design and document its trust boundary.

## Online update and storage

Use `p = sigmoid(w · (xA - xB))`. For `y` in {0,1}, apply `w_next = w + eta * ((y-p) * (xA-xB) - lambda*w)`. Clamp logits to avoid numerical overflow, bound update magnitude where needed, and validate all numbers finite.

To prevent lost updates or double training, perform dedupe and preference mutation together in a database transaction or equivalent serialized backend operation; note any Firestore transaction limitations relevant to your codebase. If a comparison is skipped, record skip but do not update weights or interactionCount used for training. Document whether saves affect a distinct engagement model.

Do not train on the same comparison twice due to user clicks, retries, or network failure. Ensure reverse-order duplicates are recognized when serving new pairs; reversal alone is not a new preference signal.

## Pair selection

1. Retrieve a bounded candidate set of eligible active listings, excluding self-owned listings and recently used pairs.
2. Mix exploitation (high predicted match), exploration (diversity/new styles), and uncertainty comparisons (predicted near 0.5). Keep diversity, stock and position fairness in view.
3. Avoid pairwise comparisons across unrelated categories when the user's shopping task is category-specific.
4. Fall back gracefully when 0 or 1 eligible listing exists, with meaningful UI messaging and conventional browse links.
5. Because student choice is influenced by price, imagery and left/right position, avoid treating all observed swipes as perfect style labels.

## Recommendation score

Rank eligible listings by `dot(userWeights, encodedFeatures)`; consider existing marketplace relevance and freshness as explicit separate, documented factors. For cold-start, use diversified eligible options with reasonable sorting, not an arbitrary learned winner. Avoid generating explanations for unsupported or unobserved taste claims.

## Deployment and cost

For MVP, online learning can run as a tiny trusted TypeScript service in the existing backend; no separate Python server is necessary. A Python notebook can be used for offline analysis, not required for runtime. Preserve architecture seams for future periodic global training and CLIP/image embeddings, but avoid integrating them prematurely.
