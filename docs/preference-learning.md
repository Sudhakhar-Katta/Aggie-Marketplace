# Preference learning architecture

## Audit and plan

The existing Next.js app has client Firebase Auth, listings, private saved/skipped
collections and a Motion swipe deck. There is no trusted mutation server. Preserve
the deck and add an explicit Compare & learn mode, so saves remain separate signals.

1. Add deterministic schema-v1 price/category/condition features and online logistic
   learning, hard-filtered rankings, and mixed pair selection.
2. Add a Node route and Firebase Admin adapter using Application Default Credentials
   (ADC). Verify student ID tokens; never accept client identity or feature values.
3. Issue private, expiring comparisons. Atomically consume a comparison, deduplicate
   the request and unordered pair, record feature snapshots and update only its UID.
4. Integrate two accessible cards, constraints, retries, and ranked recommendations.
5. Exercise pure logic, real emulator transactions/rules, and Playwright UI.

## Workflow reference

Verified https://github.com/google/elephant-goldfish-model/blob/main/README.md:
EGM supplies context-rich specification drafting and fresh-context document reviews,
bootstrap and drift checks. It is not a runtime learning library or Firebase adapter.
This feature adopts explicit specification, implementation and evidence review;
it does not claim to have run the full EGM multi-agent review protocol.

## Contracts and limits

Schema v1 encodes price/1000 capped at 1, free flag, five category buckets plus
unknown, and three condition buckets plus unknown. Missing price is neutral with a
missing flag; invalid finite ranges fail. No visual/style claims are inferred.
Learning rate .15, L2 .01, weights bounded to +/-8; schema mismatch fails explicitly.
Skip records history without training; saves use the existing saved collection.

The API loads at most 200 available candidates. Category, budget, general pickup
area and ownership are hard filters. Blocks are checked in both directions.
Cold start interleaves categories; trained rankings use a dot product. Comparisons
strictly require two distinct listings in the same supported category, in preview
and Firebase modes. Pair selection rotates exploitation, price exploration and
uncertainty within that constraint, with randomized orientation. There is no
cross-category fallback when eligible same-category pairs run out. Submissions
recheck canonical categories so edited or legacy mismatched pairs cannot train.
Unordered pair history prevents repeat training. Expired issues may be replaced.
All transaction reads precede writes; Firestore retries conflicts on each UID's
model document. Event receipts bind each idempotency key to its original payload.
No composite indexes are needed for single-field candidate queries.

Private models/issues/events are client read-only for their student; API writes
use Admin SDK. ADC must be provisioned outside this repository. Emulator mode uses
explicit server emulator hosts; never enable those in production. No secret changes,
deployments or production data writes are part of implementation verification.

## Local verification

Run `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, and
`npm.cmd run test:e2e` in preview mode. For backend integration start Firebase Auth,
Firestore and Storage emulators with project `demo-aggie-furniture-plus`, then run
`npm.cmd run test:preferences:integration` and `npm.cmd run test:rules`.

Use these PowerShell variables in the backend test terminal:

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
npm.cmd run test:preferences:integration
```

To include the authenticated HTTP acceptance test, start a separate dev server with
both emulator variables above and `NEXT_PUBLIC_FIREBASE_PROJECT_ID` set to
`demo-aggie-furniture-plus`, using `npm.cmd run dev -- --port 3100`.
In the test terminal also set
`$env:PREFERENCE_API_URL='http://127.0.0.1:3100/api/preferences'` and rerun integration.
Without this URL the HTTP test is explicitly skipped. Run rules tests separately:
they intentionally clear the demo Firestore database between cases.
Do not run integration tests and rules tests concurrently.

For real accounts configure the existing public Firebase settings and server ADC.
Open Discover, select Compare, choose opposite price/condition preferences within a category using two
verified student accounts in separate browser profiles. Choose several distinct
pairs, refresh/relogin, and compare recommendation ordering and training counts.
Check skip leaves the count unchanged, Save only changes Saved, budget/category/area
filters exclude unsuitable items, and changing a displayed listing to sold makes
submission fail without learning. Test offline retry and mobile/keyboard controls.
Synthetic tests establish correctness, not real-world predictive quality.

## Review and observed validation

- `npm.cmd test`: 9 passed, including independent opposing rankings, bounded model,
  schema checks, hard constraints, sparse inventory and unordered pair exclusion.
- `npm.cmd run typecheck` and `npm.cmd run build`: passed.
- `npm.cmd run test:preferences:integration` with both emulator hosts and API URL:
  4 passed. Real Firestore transactions covered concurrent distinct updates, duplicate
  requests, authoritative feature snapshots and invalid listings. The HTTP test used
  two verified Auth-emulator accounts and checked different persisted rankings after
  refresh requests, rejected anonymous/invalid tokens (401), and unverified or
  non-university accounts (403).
- `npm.cmd run test:rules`: 10 passed, including preference privacy and denied writes.
- Playwright: all 13 cases reported passing (10 existing, 3 new at 375/768/1280px).
  Windows dev-server teardown stalled afterward; the runner was interrupted after
  all individual results, so this run did not provide a normal process exit summary.
- `git diff --check`: passed.

Review corrections: retain idempotency key after errors; bind key to payload; consume
unordered pairs atomically; defer initial load for React Strict Mode; key comparison
UI by UID to isolate session changes. No paid/model/visual embedding service used.

Limits: no production credentials, real student accounts, production rules deployment
or real user predictive evaluation was exercised. Server ADC remains an operator setup
requirement. Candidate reads are capped at 200; history reads currently grow with
each student's pair history, requiring retention/pagination for a larger rollout.
`npm audit --omit=dev` reports four high entries through the existing Firebase client
and its gRPC dependency chain; a breaking downgrade was not applied. Preview mode
is browser-only and does not prove cloud persistence. No lint script exists.
