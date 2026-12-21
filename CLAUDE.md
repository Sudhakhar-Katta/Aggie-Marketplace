# CLAUDE.md

Guidance for Claude Code when working in this repo (Aggie Furniture Plus — a UC Davis student furniture marketplace built on Next.js + Firebase).

## Read this first
- **This is NOT stock Next.js.** The version here (16.x, Turbopack) has breaking changes. Before touching routing / layout / redirect / font / `params` / `searchParams` APIs, read the relevant guide in `node_modules/next/dist/docs/`. See also `AGENTS.md` (managed block re-added by `next dev`).
- Key gotchas confirmed in this codebase:
  - `useSearchParams` **must** be wrapped in `<Suspense>` or the production build fails. (`/welcome` does this.)
  - `redirect()` from `next/navigation` throws and is **forbidden in event handlers** — use `router.replace()`/`router.push()` there.
  - `params` and `searchParams` are **Promises** in server components.
  - `middleware` is renamed to `proxy`; `navigation()` from `next/cache` is a caching primitive, not a redirect.
- Intra-repo imports use **explicit `.ts` extensions** (e.g. `from "./domain.ts"`) because the unit tests run under `node --test` (no bundler). Follow that convention in `src/lib`.

## Commands
```powershell
npm run dev          # next dev on 127.0.0.1:3000
npm run build        # production build (also the surest check for Suspense/route errors)
npm run typecheck    # tsc --noEmit
npm test             # node --test unit suite (domain, preferences, purchase-confirmation, onboarding)
npm run test:e2e -- --trace off                 # Playwright (starts its own dev server)
firebase emulators:exec --project demo-aggie-furniture-plus --only firestore,storage "npm run test:rules"
firebase emulators:exec --project demo-aggie-furniture-plus --only firestore "npm run test:preferences:integration"  # ML parity
firebase emulators:exec --project demo-aggie-furniture-plus --only auth,firestore,storage "npm run test:signin:emulator"  # /api/auth/google + real sign-ins vs the rules
firebase emulators:exec --project demo-aggie-furniture-plus --only auth,firestore,storage "npm run test:ops:emulator"     # locking script + old-session check
npm run lock-account -- <uid> [--recover | --unlock]   # emulator + demo- project only, unless --live --project <id> (asks you to type both)
```
- Unit/rules tests use Node's built-in `node --test` (no Jest/Vitest). Rules + integration tests need the Firebase emulator (Java required).
- Playwright e2e run entirely in **preview mode** (see below); screenshots land in `test-results/` (Playwright clears that dir each run). `playwright.config.ts` starts its own server with `npm.cmd` (Windows); elsewhere, start `next dev` on a free port and set `PLAYWRIGHT_BASE_URL`.
- Run the emulator suites in separate emulator runs.
- Known pre-existing e2e flake: `redesign.spec.ts` at 375px (messaging step) can time out occasionally; passes on re-run. Not a regression.

## Preview (demo) mode
- When Firebase isn't configured, `demo === !firebaseConfigured` is true. Sample listings load, auth is unavailable, and all state lives in `localStorage`. The whole app (and the onboarding flow) is walkable this way; `AccessGate` is bypassed.
- Reset local state in the browser console with `localStorage.clear()`. Relevant keys: `aggie-preview-v1`, `aggie-onboarding-v1`, `aggie-preferences-v1-<uid>`.

## Architecture essentials
- **Provider:** everything flows through `MarketplaceProvider` (`src/components/marketplace-provider.tsx`); consume with `useMarketplace()`. It exposes `demo`, `user`, `member` (signed in through UC Davis Google: `hasUcDavisAccess` on the ID token), `displayName`, `uid`, `listings`, `saved`, `skipped`, `blocked`, `conversations`, `onboarding`, `saveOnboarding`, etc.
- **Domain enums** live in `src/lib/domain.ts`: `categories` (first entry `"All furniture"` is the no-filter sentinel; 5 real ones follow), `conditions` (`Like new > Good > Fair`), `areas` (5), `ShoppingFilters`.
- **Discover model:** a 13-feature pairwise logistic model (`src/lib/preferences.ts`, schema 1) with a Python mirror in `ml/` and parity tests. **Do not change the model, feature schema, or seed weights** — the parity tests must stay green. Server writes go only through `ComparisonService` / `/api/preferences`.
- **Example chats (`demoExchanges/{listingId}`, `DemoExchange` in `domain.ts`):** made-up chats for the sold demo listings, written only by the server; the rules allow student `get`/`list` and no writes. The provider reads them once per member (preview has none; a failed read is ignored). `browseListings()` lets sold listings that have one into Browse and `/saved`; cards mark any sold listing "Sold", and the listing page shows the chat read-only under "Example exchange". Discover, Compare, picks and recommendations never pass the example IDs, so they never show sold listings. Keep messages as an array in the doc: a `messages` subcollection would reach the trust chat monitor's collection-group query. Real conversations stay participant-only.
- **Card components:** `FurnitureGrid`/`ListingCard` (`.listing-card`, simple grid card, used on Browse/Saved/picks) vs `FurnitureCard` (`.furniture-card`, rich Discover/Compare card).
- **Styling:** follow **`DESIGN.md`** ("Lilac mix", picked 2026-12-20: DM Sans + one Instrument Serif italic `<em>` word per big heading, lilac `#B4A7FF` top bar/hero/footer with 2px ink edges, white page, ivory 4:5 tiles with 14px corners and black price tags (lilac when free), ink pill buttons with a lilac arrow circle on `a.button.primary`, search box with a hard offset shadow). Tokens live in `:root` in `globals.css`, one `/* ===== Lilac · … ===== */` block per surface. The name is "Aggie Marketplace" and the logo is the "cowch" `LogoMark` (`public/brand/cowch.svg`). Non-listing pictures are the line drawings in `public/images/drawings/`, never stock or generated images. Reuse `TilePhoto` / `PriceTag` / `Wordmark` (`ui.tsx`) and the existing classes (`button primary`, `text-link`, `section-head`, `page-heading`, `form-field`, `inline-error`, `empty-state`, `furniture-grid`). Lead photos come from `src/lib/photos.ts` (cleaned copy first, then every seller photo).

## First-run onboarding (feature/onboarding)
Added a 5-step first-run flow at **`/welcome`** (one screen per step, `Step N of 5`, Back on each, "Finish later" everywhere, phone-sticky primary button, focus-to-h1 + `aria-live` on sign-in status).

### The steps
1. **Welcome** (signed-out) — value points + Create account / I already have an account.
2. **Sign in with UC Davis Google, then first name** — `GoogleSignIn` (see below). After sign-in, an account with no name gets "What should other students call you?" (skippable; then other students see "Aggie student"). Reuses `authError`.
3. **What brings you here?** — Buy / Sell / Both + optional move timing. Skippable (recorded).
4. **Your setup** (all optional, skippable) — categories (≤5), budget, pickup area, lowest condition, then an inline "Teach Discover your taste" mounting the existing `PreferenceDiscovery`.
5. **Community guidelines** — 5 plain-language points + required "I agree" checkbox, then a finish screen (Buyers get "Your picks" rows + Discover; Sellers get "List your first item"; Both get both).

### Files
- New: `src/lib/onboarding.ts` (enums, defaults, `ONBOARDING_VERSION`, `validateOnboarding()` mirroring the rules, `normalizeOnboarding`, `onboardingToFilters`, `firstUnfinishedStep`), `src/lib/auth-client.ts` (shared `authError`), `src/components/welcome.tsx`, `src/app/welcome/page.tsx` (`<Suspense>` wrapper), `src/components/getting-started-checklist.tsx`, `src/components/setup-filter-chip.tsx`, `src/components/home-onboarding-redirect.tsx`, `tests/onboarding.test.ts`, `tests/e2e/onboarding.spec.ts`.
- Modified: `marketplace-provider.tsx` (onboarding state + `saveOnboarding`), `profile.tsx` (imports shared auth helpers; "Edit your setup" → `/welcome?edit=1`), `ui.tsx` (`AccessGate` → "Get started" primary + smaller "Sign in"), `browse.tsx` + `discover.tsx` (seed filters from setup, "From your setup · Reset" chip, checklist on Browse), `app/page.tsx` (one-time resume redirect), `firestore.rules` + `tests/rules.test.mjs`, `package.json` (test script), `globals.css` (`.onboarding-*`, `.setup-chip-row`, `.getting-started`).

### Data model
Stored on `users/{uid}` (self read/write only) and, in preview, in `localStorage["aggie-onboarding-v1"]`. `saveOnboarding(partial)` always merges + writes the **complete** object (every key present) so the rules' `keys().hasOnly([...])` + type checks pass.
Keys: `onboardingVersion` (int, 1) · `intent` (`buy`|`sell`|`both`) · `moveTiming?` (`this-quarter`|`next-quarter`|`browsing`) · `categories` (≤5 valid) · `maxPrice` (`null`|0|25|50|100) · `area` (`""`|valid) · `minCondition` (`""`|valid) · `guidelinesAcceptedAt` (number) · `completedAt` (number|null) · `skippedSteps` (string[], ≤6) · `checklistDismissed` (bool) · `updatedAt` (number).

### firestore.rules
`users/{uid}` document is now owner `get` / `create` / `update` (validated by `validOnboarding()`), **no list, no delete**. The existing `saved`/`skipped`/`blocks` subcollection rules are untouched (independent nested match). Keep `validOnboarding()` in `firestore.rules` and `validateOnboarding()` in `src/lib/onboarding.ts` in lockstep.

### Behavior / decisions (worth knowing before changing)
- **`member` comes from the ID token:** the provider uses `onIdTokenChanged` + `getIdTokenResult()`, so it follows the token the rules see. `/welcome` waits for `loading` before redirecting, or the page would bounce to step 1 before sign-in state arrives.
- **Auto `/`→`/welcome` redirect** fires only for real members with `completedAt === null`, once per session (sessionStorage guard), resuming at the first unfinished step. Never in preview, so Browse stays put for signed-out/e2e.
- **PreferenceDiscovery is mounted unchanged** (model untouched). "Up to 3 pairs" is soft copy; the hard signal is the checklist's `interactionCount >= 3`.
- **Getting-started checklist** shows for `demo || member`, hides on completion or dismissal, and derives every item from real state (`saved`, `conversations`, own listings, preference `interactionCount` — read from `localStorage` in preview, one `/api/preferences` fetch for members). Never a stored counter.
- **Setup filter chip** ("From your setup · Reset") seeds Browse/Discover from saved budget/area/condition; Reset clears only the live filters, never the saved onboarding.
- Steps are driven by `?step=`; `?edit=1` enters at step 3 and limits to steps 3–4 (Profile's "Edit your setup").
- Intent defaults to `both`.

### Gotcha learned here
In `welcome.tsx`, keep the shell/wrapper and each step component **module-scoped** (not defined inside `WelcomeFlow`). A component defined inside the render body gets a new identity each render and remounts the step (clearing typed inputs on, e.g., a sign-in error). Step components that read `onboarding` into local state also need a one-time sync effect, because `onboarding` loads asynchronously after mount in both preview and member modes.

## Git / workflow
- Don't push or open PRs unless asked. Branch off `main`.
- Commit messages end with: `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.
- Unrelated in-progress files from before this feature were stashed (`git stash list`) rather than deleted — recover with `git stash pop` if needed.

## Routes & the signed-out → onboarding → dashboard journey (feature/onboarding)
The app is organized around a central routing policy so visitors, half-finished members, and returning students always land in the right place.

- **`/` (landing)** — server `page.tsx` holds the indexable metadata + Open Graph (hero image); it renders the client `HomeGate`. `HomeGate` waits for auth loading, then shows `<Landing>` for visitors or redirects members. `/?q=…` forwards to `/browse?q=…`.
- **`/browse`** — the marketplace grid (moved here from `/`). `BrowsePage` seeds its search from the `q` param (needs a `<Suspense>` wrapper — so does `/saved`, which also renders `BrowsePage`).
- **`/dashboard`** — home for members (and the preview visitor). `DashboardGate` → `<Dashboard>`: greeting, the Getting-started checklist (moved here from Browse), Picks for you (`recommend()` with the saved-setup constraints; connected mode reuses `/api/preferences` `next` recommendations), Inbox/Saved/Your-listings cards, and quick actions. All real state, skeletons while picks load. `noindex`.
- **`/login`** — real sign-in via the shared `<GoogleSignIn>`; `/signup` redirects to `/welcome` (account creation lives in onboarding). Both `noindex`; `/welcome` and `/profile` are `noindex` too.

### Routing policy — `src/lib/routing.ts` (unit-tested in `tests/routing.test.ts`)
Pure resolvers keyed on `AuthView = { demo, signedIn, member, named, completed }`: `resolveHome`, `resolveDashboard`, `resolveAuthPage`, `nameStepPath`, `resolveAfterName`, and `safeNext` (internal paths only; refuses a leading `//`, any control character or backslash, and anything that leaves the origin when parsed as a URL; sign-in pages are never a destination after signing in). The client gates apply them **after** `loading` finishes (no flash of the wrong page) and have no redirect loops — every table row is a test. The `/`→`/welcome` resume for an unfinished member fires **once per session** (sessionStorage), then `/` goes to the dashboard.

### Shared GoogleSignIn — `src/components/google-sign-in.tsx`
"Continue with UC Davis Google" (Google Identity Services via `src/lib/google-identity.ts`: popup, `auto_select: false`, `hd` hint), reused by welcome step 2 and `/login`. Props: `disabled` (preview: Google's button switched off) + `disabledAction` (the "Continue in preview" button), `leading` (Back), `actionsClassName`. Preview never fakes a sign-in. Help text near the button covers in-app browsers ("If this doesn't open, use Safari or Chrome") and shared computers; sign-out calls `disableGoogleAutoSelect()`. The emulator-only test sign-in (`src/components/emulator-sign-in.tsx`, an unsigned custom token with the same mark) loads through a `next/dynamic` guarded by `NODE_ENV !== "production"` and `NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true"`, so production bundles don't contain it.

### Navigation (`ui.tsx` Shell)
`appChrome = member || demo`. App chrome: Home(`/dashboard`)/Browse(`/browse`)/Discover/Saved/Inbox + Sell pill + avatar; logo → `/dashboard`; phone tab bar Home/Browse/Sell/Saved/Inbox (Discover reachable from Home/Browse). Signed-out (or signed in without the UC Davis Google mark): lean header (logo → `/`, "Sign in" → `/login`, "Get started" → `/welcome`). `AccessGate`'s "Sign in" keeps `?next=`. At the 768–1050px tablet range the five-item nav needs the reclaimed width from hiding the brand subtitle and collapsing the Sell button to its icon — don't re-add them there or the header overflows (a real e2e failure).

### Connected vs preview, and env
`firebaseConfigured` = all five `NEXT_PUBLIC_FIREBASE_*` set. `npm run check:env` (`scripts/check-env.mjs`) prints which are missing, by name only, plus `NEXT_PUBLIC_GOOGLE_CLIENT_ID`. Next inlines that public client ID at build time, even in the server route, so set it at BUILD and RUNTIME. To exercise real sign-in locally, use the emulator recipe in README "Run locally against emulators"; `npm run dev:local` runs the app against local emulators; `scripts/verify-emulator-signup.mjs` drives the emulator test sign-in → name → setup → `/profile` against them.

### Metadata (this Next version)
`metadataBase` is set in the root `app/layout.tsx` (from `NEXT_PUBLIC_SITE_URL`, else localhost) so relative OG images resolve. Per-page `metadata`/`robots` only work in **Server Component** `page.tsx` — keep interactive logic in a `"use client"` child it renders. `robots: { index:false, follow:false }` for auth/welcome/dashboard.

### e2e note
A few heavy flows (in-person exchange, failed-meetup) are timing-sensitive under serial load on the local dev server; `playwright.config.ts` sets `retries: 2`. Every test passes in isolation — if one fails, reproduce it alone before assuming a regression.

## UC Davis Google sign-in, per-user Compare pairs, safe real-project work (prompt 3)
Product decisions recorded here so later work doesn't undo them.

### Ground rules
- `.env.local` holds the **real** `aggie-furniture-plus` web config + a service account (`FIREBASE_ADMIN_*`). Never print, log or commit any value from it, or any Resend or Anthropic key value.
- Never push, open a PR, or run any `firebase deploy` without asking. Never run a bare `firebase deploy` or `--only firestore`, because both also deploy the rules. Deploy the app with `--only apphosting`.
- **Rules deploy (Tony's decision 4):** both moderators start fresh with UC Davis Google. Follow the README's **Switch-over order** (under **Sign-in: UC Davis Google only**): indexes first, then the app, and once Tony's first Google sign-in works on live, both rulesets right away, then the 10-minute wait and the old-session check, with moderator records last. That locks out the old password accounts, and it replaces the old "wait for every account to verify" rule. With this switch, the README's temporary `sentAt` message rule is skipped. Each live change still needs Tony's yes.
- Never write sample/seed data to `aggie-furniture-plus`, except the approved demo data (Tony's decision, 2026-12-02): it loads only after the Google switch-over is finished, is clearly marked as demo, and each load needs Tony's yes. `seed:local` and `python -m ml.trust.seed` stay emulator-only (`demo-*` project ids).
- "Done" for the prompt 3 work = **unit tests only** (`npm run typecheck`, `npm test`). No Playwright, emulator rules tests, Python tests, or screenshots were run; e2e specs were updated best-effort but are unverified.

### 1. Sign-in: UC Davis Google only
Replaces email verification (PR #8) and its bot check (PR #9), which were removed.
- The only way in is `POST /api/auth/google` (`src/lib/google-signin-server.ts`, pure checks in `src/lib/google-signin.ts`). In order: client ID set (before looking at the proof) and `adminServices()` → 503; Google's keys downloaded (503), then signature, issuer (Google's two only), expiry and audience (401), with one reused `OAuth2Client`; `email_verified === true`, `hd === "ucdavis.edu"` and an exact `@ucdavis.edu` email → 403; one Firestore transaction on `googleAccounts/{sub}` = `{ uid, email, createdAt }` with a random uid (a missing or invalid uid is a 500, never a new account; the email is saved only when it changes); `createCustomToken(uid, { ucdavis: true })` with `Cache-Control: no-store` (503 if signing fails). Bodies over 8 KB → 413. Logs only a fixed reason, or `ok <uid>`. Never log the proof, the custom token, the email or library error messages.
- **Access check:** `hasUcDavisAccess(token)` in `src/lib/access.ts` = `firebase.sign_in_provider === "custom" && ucdavis === true` on the whole decoded token. `student()` in `firestore.rules` and `storage.rules` is the same expression. The provider reads it from `getIdTokenResult()`, never from an email. Every server route checks it on `verifyIdToken(token, true)`: `/api/preferences`, `/api/trust/events`, `/api/listing-suggestions` (`handleSuggestionRequest`) and `/api/price-suggestion` (`handlePriceRequest` in `src/lib/price-suggestions-server.ts`). Any new route must do the same.
- Never set `ucdavis` as a permanent claim. Never create custom tokens with `ucdavis` anywhere else. Never delete or edit `googleAccounts` records, and never match accounts by email. Never show or trust the email in a sign-in token; `/profile` shows "Signed in with UC Davis Google" and the account ID.
- **Names:** the student types a first name (`saveDisplayName` → `updateProfile` + `reload`), asked whenever the account has none, also from `/login`. Never fill it from Google.
- The provider's `loading` stays true until the member's saved setup has loaded, or finished accounts look unfinished and get sent to onboarding.
- Onboarding is **5 steps**: 1 Welcome · 2 UC Davis Google, then first name · 3 What brings you here · 4 Your setup · 5 Guidelines. `?edit=1` = steps 3–4.
- Routing table (`src/lib/routing.ts`, `AuthView = { demo, signedIn, member, named, completed }`): signed-out → landing / dashboard→`/login?next=/dashboard`; signed in without the mark → same as signed out (login renders, no loop); member without a name → login/signup go to `/welcome?step=2` (keeping a safe `next`); member not done → resume once per session; member done → dashboard.
- `/admin` shows loading errors instead of empty lists, so the switch-over checks can be trusted.
- Accounts are locked with `npm run lock-account` (`scripts/lock-account.mjs`), never deleted. `--recover` removes added sign-in methods and the email while the account stays locked. `--unlock` refuses while any sign-in method, email, phone number or password remains, and until 2 hours 30 minutes after sessions were last ended. `scripts/session-check.js` is the read-only old-session check for the switch-over.

### 2. Compare pairs (`pickPair` / `selectPair` in `src/lib/preferences.ts`)
- Model untouched (encode/predict/learn/FEATURE_SCHEMA/bounds/`ml/`). Only pair *selection* changed.
- Per-user: connected = signed-in uid; preview = random `previewUserId` in `localStorage["aggie-preview-user-v1"]`, exposed as `preferenceUid` from the provider (the provider's `uid` stays `preview-student` for preview ownership). Preference state key: `aggie-preferences-v1-<preferenceUid>`. Dashboard "Reset preview" and landing "Get started" (preview) mint a new id.
- Round 0 = seeded shuffle, seed = hash(uid + round); explore / spread / most-uncertain rotation kept.
- Fallbacks: unseen same-category → unseen cross-category (only with `allowCrossCategory`, which the UI/server pass) → longest-ago answered pair ("You've seen this pair before"). `null` only when < 2 eligible listings → "Not enough furniture matches your filters yet" + "Clear filters". `exclude` (the pair on screen) is never returned when another pair exists.
- Server: consumption is per **issue**; a repeated pair gets a new issue id and can be answered. Issues record `allowCrossCategory`; legacy issues without it still require same-category. Decision logic is the pure `evaluateSubmission()`.

### 3. Real project safety
- Missing Storage bucket → "Photo uploads aren't set up yet. Ask the site admin to enable Firebase Storage." (`storageSetupMessage` in `src/lib/storage-errors.ts`). Upload rules/limits unchanged.
- `npm run seed:local` (emulator-only guard: `FIRESTORE_EMULATOR_HOST` set + project id starts with `demo-`) writes 24 fictional listings owned by two seed accounts (`seed-seller-a`, `seed-seller-b`, no email or password; sign in as one with the emulator test sign-in).
- `npm run dev:local` starts Auth/Firestore/Storage emulators for `demo-aggie-furniture-plus` and runs `next dev` with demo config, blanking every `.env.local` name so real values are ignored (Next never overrides a var already defined in `process.env`). Needs Java 21 + Firebase CLI.
- Deploy rules (owner runs, after review): `firebase deploy --only firestore:rules,storage --project aggie-furniture-plus`. Always deploy both: the Storage bucket exists, and both rulesets use the same `student()`. Index changes: `--only firestore:indexes`. Follow the switch-over steps (README → **Sign-in: UC Davis Google only**).

## User trust scoring (steps 1–3: events, simulator, rules) — Python
- Lives in **`ml/trust/`** (stdlib Python 3.11+): `events.py` (types, `validate_trust_event`), `scoring.py` (`score_user`/`score_all`, `TrustConfig`, `score_document`), `simulator.py` (mulberry32-seeded), `evaluation.py`, `seed.py` (emulator REST writer), `export_preview.py`. Tests: `ml/tests/test_trust_*.py`.
- TypeScript holds only types + labels (`src/lib/trust.ts`) and `src/lib/trust-preview.json` (preview /admin data). A pytest fails if that JSON drifts: rerun `python -m ml.trust.export_preview` after any scoring/simulator change.
- **Never auto-act.** The strongest output is `needsReview`; `/admin` "People to review" is read-only. Don't add ban/hide side effects.
- `trustEvents` / `trustScores`: admin read only, no client writes. Simulated data is always `demo: true`; `python -m ml.trust.seed` is emulator-only (same guard as `seed:local`). Score docs never contain the ground-truth profile.
- **Message times:** the chat monitor uses `sentAt` (the rules require it to equal `request.time`) and never relies on the sender's `createdAt`. It saves its place in `trustAgent/state.chatPosition` as `{sentAt, path}`, because messages can share a server time. `messages_for()` sorts by Firestore's `create_time`. It needs the `messages.sentAt` collection-group index, not `messages.createdAt`. **Deploying the app or the final rules in the wrong order breaks chat.** Follow the `sentAt` deploy order in the README.
- Weights were tuned on seeds 1–3 only; the held-out gate uses seeds 11–15. Don't tune on held-out seeds. Writing to the real project later needs the `google-cloud-firestore`/`firebase-admin` Python package (the emulator client is REST-only). 
- **Real events:** `/api/trust/events` (planner `src/lib/trust-events.ts`, pure + unit tested) writes `trustEvents` with deterministic ids via `create()`, upserts `trustSubjects`, and enqueues `trustQueue/{uid}`. Called from `confirmPurchase` (sync) and `TrustFeedback` in the inbox (feedback/report). Events are derived from the conversation, never from client-claimed facts.
- **AI-estimated conditions** (`conditionSource: "ai-estimate"` on the listing): condition feedback isn't recorded, and "worse condition" reports add no points. `/admin` always lists these reports separately, even if the student's score is 0. Claude's reviewer sees where the rating came from. Everything else counts as normal. **A seller could set the flag themselves, so it only counts if the server saved a matching rating in `aiEstimates`** (same listing, seller and condition, saved before the buyer started the chat). Otherwise, it's treated as the seller's own rating. Use Firestore's creation time for the chat, because its `createdAt` comes from the buyer's browser. Don't use a later time: the seller controls when a request is accepted, so they could get a rating after meeting the buyer. `toTrustListing()` and Python's `has_ai_estimate()` both check this, so keep them the same. Only `/api/listing-suggestions` saves these records. Never use them to question a rating the seller chose. **Known gaps:** a record can't show that the photos are of the real item. If they meet before this chat starts, the seller could get an AI rating in between. Scoring uses the listing's current rating, not the one the buyer saw. While an item is available (including after a cancelled meetup, or if a request is never accepted), a seller could change their rating, or switch to an older AI rating, to avoid points. Changing the rating then can also cost an honest seller the exemption. Saving the rating when each chat starts and again when the request is accepted would help, but scoring would still need a rule for changes in between. It also wouldn't show what the buyer saw if they met before the request was accepted, or if it never was.
- **Agent** (`ml/trust/agent.py`): queue → rescore → Claude review (`reviewer.py`) for review/watch users whose score/eventCount changed → `trustFindings/{uid}`; `--chats` runs `chat_monitor.py` → `chatFlags`. Stores in `stores.py` (`SimStore` offline, `FirestoreStore` refuses the real project without `--live`). Prompts are pseudonymous (THEM/OTHER, conversation letters) and fence+escape student text. Tests use a fake client; no real Claude call has been made from CI. Findings in `trust-preview.json` only ever come from a real run (`--offline --export-preview`).
- Rules: moderators may only set `moderatorDecision`/`decidedBy`/`decidedAt`/`status` on findings and `status` on chat flags. `firestore.indexes.json` adds the `messages.createdAt` and `messages.sentAt` collection-group indexes. The chat monitor uses `sentAt`.

## AI listing suggestions and condition flag
- **Both parts are on without the photo test (Tony's decisions, 2026-12-02).** Detail suggestions: `ANTHROPIC_API_KEY` from Secret Manager and `AI_LISTING_DETAILS=on` in `apphosting.yaml`. Condition features: the key and `CLAUDE_MODEL` in `CONDITION_TESTED_MODELS`, which lists `claude-opus-5-5`. Run the photo test when items are ready, and take the model out if condition fails. Clear that list whenever the model, effort, rating guide, prompt or photo settings change, and ask Tony before keeping detail suggestions on after such a change. Preview mode never uses AI.
- **Files:** `src/lib/listing-suggestions.ts` (shared, safe for the browser), `listing-suggestions-server.ts` (prompt, reply checks, limits, saved estimates and handler; server only), `claude-photo.ts` (JPEG copies; keep this function self-contained because the photo test also runs it), and `src/app/api/listing-suggestions/route.ts`. Automated tests must use a fake Claude client, and paid calls need approval.
- **Never** show "verified", block publishing because of Claude's rating, show the photo check to anyone except the seller, or use it to add trust points. A failed or slow check never blocks publishing. Claude never sees the seller's rating.
- **Descriptions:** Claude returns 2-5 short points. `readClaudeReply()` turns them into `• ` lines, so sellers can use or copy them as the full description. It needs to make sense without the title. Keep it short, specific and in everyday words, without opinions or filler.
- **`conditionSource: "ai-estimate"`** is optional, and is only set when the seller chooses Claude's estimate. Leave it out otherwise, because Firestore rejects `undefined`. `saveListing()` uses `withConditionSource()` for this. New listings start without a condition. Don't add "Poor" or any other value to `conditions`, because Discover uses that list as model inputs.
- **Rules:** they must be live before any listing uses `conditionSource`. A rules deploy also switches sign-in to UC Davis Google only, so it happens only in the switch-over (README → **Sign-in: UC Davis Google only**). Keep the field while any listing has it. The condition and flag can only change while a listing is available. `ListingEditor` is keyed by listing ID, so live updates don't erase what the seller is typing.
- **Saved estimates (`aiEstimates`):** the rules can't prove that Claude chose a rating, so someone could set the flag directly. The server saves each Like new, Good or Fair rating as `{ listingId, sellerId, condition, createdAt }` before the seller sees it. If that fails, so does the request. Clients can't read or write these records. Trust scoring must only treat a listing as AI-rated if a record has the same listing, seller and condition, and was saved before the buyer started the chat. Use Firestore's creation time for the chat, because its `createdAt` comes from the buyer's browser. Don't use a later time, such as when the request is accepted: the seller controls that, so they could get a rating after meeting the buyer. Never use these records to question a rating the seller chose. The form creates a new listing's ID when it opens, sends it with the photos, and passes it to `saveListing()`. Keep these the same, or honest sellers' estimates won't match.
- **Known gaps:** a record can't show that the photos are of the real item. A seller could use photos of a nicer item, or keep trying until they get a better rating. If they meet before this chat starts, the seller could get a rating in between. A record also can't show which rating the buyer saw. While an item is available (including after a cancelled meetup, or if a request is never accepted), a seller could switch to an older AI rating to avoid points. Changing the rating then can also cost an honest seller the exemption. Saving the rating when each chat starts and again when the request is accepted would help, but scoring would still need a rule for changes in between. It also wouldn't show what the buyer saw if they met before the request was accepted, or if it never was.
- **Tests:** `npm test` covers the logic and photo-test scoring. The AI form tests (`tests/e2e/listing-suggestions.spec.ts`) need `npm run dev:local` and `E2E_EMULATORS=1`. `scripts/test-condition-ratings.mjs` only makes paid calls with `--run`.

## Early sellers mode (before launch)
- `src/lib/launch.ts` (pure, `tests/launch.test.ts`) + `src/components/launch.tsx` (`useLaunch`, `EarlyBanner`, `Countdown`) + `opens-soon.tsx`. Config in `apphosting.yaml`: `NEXT_PUBLIC_LAUNCH_AT` (ISO with offset; 2027-01-11T00:00:00-08:00) and `NEXT_PUBLIC_LAUNCH_MODE` (`auto` | `early` | `open`). Unset = open, so dev, preview and e2e are unchanged.
- Before launch (`closed`): Browse/Discover/Saved and other students' listings show `OpensSoon`; nav hides them; `/` for visitors is `EarlyLanding` (big date + countdown, "Start listing"); dashboard shows the early card instead of picks/saved; onboarding skips the Compare pairs and buyer picks. Selling, own listings, inbox, profile work. Real moderators (not the preview visitor) see everything.
- Flips open by itself at the launch time (timer in `useLaunch`), no deploy. The lock is client-side only: Firestore rules still let students read listings (a rules change belongs to the rules deploy).
- Never show made-up counts: "N pieces listed so far" is the real number of available listings.
