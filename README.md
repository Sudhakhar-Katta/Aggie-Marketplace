# Aggie Furniture Plus

A mobile-first furniture marketplace for UC Davis students. Built with Next.js App Router, strict TypeScript, Tailwind CSS, Firebase Authentication, Cloud Firestore, Firebase Storage, and Motion.

Read `SKILL.md` for environment/authentication requirements and `AGGIE_DESIGN.md` for design requirements. Neither source file was changed. Their responsibilities are complementary; the older AIC heading in the setup skill does not change the Firebase project ID.

## Run locally

```powershell
npm.cmd ci
npm.cmd run dev
```

Open http://127.0.0.1:3000. Node 20.9+ is required; development was verified with Node 24.16.0.

With no Firebase configuration, the application runs a clearly labeled **local preview**. Fictional listings, saves, skips, messages, and preview-created listings are stored only in this browser. Preview identity is never treated as an authenticated university account. Preview messages and reports do not reach other people. Browser storage is not suitable for sensitive information. Clear site data to reset the preview.

## Connect the existing Firebase project

1. Complete human browser authentication per `SKILL.md`; verify that `firebase.cmd projects:list` includes `aggie-furniture-plus`. Do not replace other accounts or global defaults.
2. Inspect the existing Firebase web app and enabled services before making cloud changes.
3. Create `.env.local` with the **existing web app's public configuration** from Firebase project settings (the five `NEXT_PUBLIC_FIREBASE_*` values) and the server service account (`FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`, used by the server routes). Do not invent API keys, storage bucket names, or app IDs, and never commit or paste these values anywhere. `npm run check:env` reports which names are missing (names only).
4. Sign-in is UC Davis Google only (see **Sign-in: UC Davis Google only** below). It also needs the public `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, and the server must be able to sign Firebase custom tokens. Firebase's own Google sign-in provider stays **off**.
5. Review the security rules before deploying them. **Never run a bare `firebase deploy` or `--only firestore`** (that also pushes indexes and can't be split from the rules). Rules go out together, and only as part of a reviewed, approved rollout: `firebase deploy --only firestore:rules,storage --project aggie-furniture-plus`. Index changes are a separate step: `firebase deploy --only firestore:indexes --project aggie-furniture-plus`. **Do not use the live data model under permissive rules.**
6. Restart the Next.js server after changing environment values; public configuration is embedded at build time.

All five Firebase environment fields are required to enter connected mode. With configuration present, signed-out users (and sessions that didn't come from UC Davis Google sign-in) see the student sign-in gate. Live mode never seeds or mixes in sample data. `.firebaserc` sets the default project to `aggie-furniture-plus`; no global account selection was changed.

If the project has no Storage bucket, creating a listing with photos shows "Photo uploads aren't set up yet. Ask the site admin to enable Firebase Storage." instead of a raw Firebase error. Upload rules and limits are unchanged.

## Sign-in: UC Davis Google only

**Status (2026-12-01): built and tested locally on branch `claude/google-only-signin`, not deployed.** It follows version 2 of the Google-only sign-in plan (kept outside the repo). Nothing live has changed: the live site still runs `main`'s email-based rules and password sign-in until the owner runs the approved switch-over. The privacy policy and terms (`/privacy`, `/terms`) are **drafts** that Tony and Satya must approve before any deploy, and their contact address is a placeholder.

How it works:

1. `/login` and step 2 of `/welcome` show Google's own button ("Continue with UC Davis Google", Google Identity Services, popup, never automatic sign-in, with a `ucdavis.edu` hint that only helps people pick the right account).
2. The page posts Google's proof (its ID token) in the request body to `POST /api/auth/google` (no cookies, never in the address).
3. The route checks, in order: the Google client ID is set (before looking at the proof) and the Firebase server tools start (503); Google's keys download (503), then the proof's signature, issuer, expiry and audience (401); `email_verified === true`, `hd === "ucdavis.edu"` and an exact `@ucdavis.edu` email (403). Then, in one Firestore transaction, it finds or creates `googleAccounts/{Google account ID}` = `{ uid, email, createdAt }` with a **random** account ID (500 on failure; a record with a missing or invalid `uid` is an error, never a new account). Finally it creates a custom token for that account with the developer claim `ucdavis: true` and sends it with `Cache-Control: no-store` (503 if signing fails). Bodies over 8 KB are refused. It logs only a fixed reason, or the account ID on success.
4. The page calls `signInWithCustomToken`. New accounts have no email, name or photo; the student types a first name (step 2 asks whenever the account has none, even when they came from `/login`; skipping shows "Aggie student"). Google's name and photo are never saved.

The access rule, the same everywhere: `request.auth.token.firebase.sign_in_provider == 'custom' && request.auth.token.ucdavis == true` (`student()` in `firestore.rules` and `storage.rules`, `hasUcDavisAccess()` in `src/lib/access.ts` for the app, `/api/preferences`, `/api/trust/events` and `purchase-confirmation.ts`). It takes the whole decoded token, never an email. Only `/api/auth/google` may create custom tokens with `ucdavis`, and `ucdavis` must never be set as a permanent claim on an account. `googleAccounts` has no rule, so the rules refuse every client read and write; only the server uses it.

- **`/profile`** says "Signed in with UC Davis Google" and shows the person's own account ID (moderator records use it), never an email. The password and "Forgot your password?" forms are gone, and `/api/auth/send-verification` and the `resend` package were removed.
- **`next` after sign-in** (`safeNext` in `src/lib/routing.ts`) only accepts a path on this site: it must start with one `/`, may not contain a backslash or any control character (browsers strip tabs and newlines, which would turn `/<tab>/evil.com` into `//evil.com`), and must keep the same origin when parsed as a URL.
- **Sign-out** also turns off Google's automatic sign-in on that browser. The help text near the button covers in-app browsers ("If this doesn't open, use Safari or Chrome") and shared computers.
- **Preview mode** shows Google's button switched off plus "Continue in preview". Nobody is signed in.
- **`NEXT_PUBLIC_GOOGLE_CLIENT_ID`** (public) must be set at **BUILD and RUNTIME**: Next inlines `NEXT_PUBLIC_` values when it builds, even in the server route, so a build without it makes `/api/auth/google` return 503 until it is rebuilt with the value. It is **not** in `apphosting.yaml` yet, because the live client doesn't exist; it gets added at plan step 3.3, after Tony and Satya pass the local test with that client. Without it the page says sign-in isn't set up (the emulator test sign-in still works locally).
- **Emulator test sign-in:** when `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true` in a non-production build, the sign-in step also shows "Emulator test sign-in (local only)". The page builds its own unsigned custom token with the same mark; the Auth emulator accepts unsigned tokens and real Firebase refuses them, so the server needs no shortcut. `next build` leaves this code out entirely (checked by building with the emulator flag set).
- **Moderators** start fresh: the old password accounts get no access under the new rules. After someone signs in with Google, create `admins/<their account ID from /profile>`.
- **Limits:** this proves someone controls a UC Davis Google account, not that they're a current student. There's no backup way to sign in if UC Davis blocks the app or someone loses their account. Copied sign-ins and banned people need the locking script below; ending sessions alone isn't enough. Real-Firebase behavior (token renewal keeping the mark, the server's signing permission, disabled and deleted accounts) was tested only partly, on a throwaway project, and must be retested before launch.

### Locking an account (`npm run lock-account`)

`scripts/lock-account.mjs` (logic in `scripts/lib/lock-account.mjs`):

- `npm run lock-account -- <uid>` **locks** (bans): disables the account, or creates it already disabled if it doesn't exist (so a saved token can't create it later), then ends its sessions. It retries if the account is deleted or recreated while it runs, and reports success only after reading the account back disabled. Remove any `admins/<uid>` record by hand. **Never delete an account to ban someone**: signing in again recreates the same ID without the ban.
- `--recover` is for a copied sign-in: it locks the account, then, while it's still locked, removes every added sign-in method (password, linked Google, phone) and the email, confirms none are left (the password through an admin `accounts:lookup`, which also sees a password added without an email), ends sessions again and leaves it locked. A plain lock never does this.
- `--unlock` refuses ("Run --recover first.") while the account has any sign-in method, email, phone number or password, and refuses until **2 hours 30 minutes** after its sessions were last ended (plan section 5), printing the earliest time. There is no flag to skip the wait. Then it ends sessions again and turns the account back on. Restore any moderator record last, by hand.
- The password check was tested in the Auth emulator and, on 2026-12-02, on a real throwaway Firebase project using Identity Platform, with the owner's credentials. There, `accounts:lookup` returned a hash (redacted, but present) for every account with a password, including one set with no email, and none for a plain server account. Removing the methods, email and password cleared all of them. The script itself, with `--live` and Application Default Credentials, wasn't run on a real project, and regular Firebase sign-in (like live) wasn't tested. Run it with an owner's credentials.
- Because of that, `--unlock` can't turn an old **password** account back on (rollback after switch-over step 9). Do that by hand in the Firebase console after confirming who controls it, ending its sessions first, as the plan says.
- Without `--live` it refuses unless `FIREBASE_AUTH_EMULATOR_HOST` is set and the project starts with `demo-`. With `--live --project <id>` it shows the project and account ID and makes you type both; it uses Application Default Credentials (`gcloud auth application-default login`) and refuses downloaded keys. Each live use needs Tony's yes.

### Old-session check (switch-over steps 3 and 6)

`scripts/session-check.js` is a read-only snippet for the browser profile that holds the **old password** sign-in. Open a static file on the site in that profile (for example `/images/sofa.png`), fill in `SETTINGS` (the expected account ID, sign-in type `password`, and the expected codes: step 3 = Firestore 200 and Storage 404, step 6 = both 403), then paste the file into the DevTools console. It reads the saved session, never shows, saves or refreshes the token, requests `users/<uid>` and a made-up photo at `listings/check/check/check`, and prints only the account ID, sign-in type, expiry and the two response codes, with PASS or FAIL. It fails if the account or sign-in type is wrong or the token has expired. Only paste this reviewed file from the repo. It's a console snippet because step 3 runs before the new app is deployed, so the check has to read the old session where it's stored.

## Run locally against emulators (`npm run dev:local`)

Prerequisites: **Java 21+** on `PATH` (the Firestore emulator needs it) and the **Firebase CLI** (`npm i -g firebase-tools`).

```powershell
npm run dev:local
```

This starts the Auth, Firestore and Storage emulators for `demo-aggie-furniture-plus`, waits for their ports, then runs `next dev` on http://127.0.0.1:3000 with a demo web config. Every name in `.env.local` is blanked for this process, so the **real** values there are ignored (nothing is read out or printed) — you never touch `aggie-furniture-plus`. Emulator UI: http://127.0.0.1:4000. Ctrl+C stops everything. The app's browser code connects to the emulators on the default ports (9099, 8080, 9199), so stop anything else using them first.

To try a real UC Davis Google sign-in locally (plan step 3.3), set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in the shell (not in `.env.local`, whose names are blanked here) to a client that allows `http://localhost`. The route then checks the real Google proof and signs in to the Auth emulator.

To fill the emulator with sample furniture, in a second terminal:

```powershell
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"; $env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"; npm run seed:local
```

`seed:local` writes 24 clearly fictional listings (at least four per category, using `public/images`) owned by two seed accounts (`seed-seller-a`, `seed-seller-b`, emulator only, with no email or password). It exits with an error unless `FIRESTORE_EMULATOR_HOST` is set and the project id starts with `demo-`, so it can never write to the real project.

Then open http://127.0.0.1:3000/welcome, choose **Create account**, and use **Emulator test sign-in (local only)** with any test account ID (or `seed-seller-a` to act as a seed seller). A new account is asked for a first name, then goes to "What brings you here?" (step 3 of 5). `node scripts/verify-emulator-signup.mjs` walks this flow in Chrome while `dev:local` runs.

## Architecture

| Location | Responsibility |
| --- | --- |
| `src/app/` | App Router pages, layout, metadata, shared design tokens and responsive styles |
| `src/components/ui.tsx` | Navigation shell, buttons through shared CSS, icons, image fallback, cards, access gate and empty states |
| `src/components/marketplace-provider.tsx` | Student session, isolated preview storage, Firestore subscriptions, listing uploads, saves, blocks and atomic purchase actions |
| `src/components/browse.tsx` | Search, budget/category/condition/area filters, user-controlled sorting, saved listings |
| `src/components/discover.tsx` | Motion drag/swipe, Save/Skip buttons, keyboard controls, reduced-motion behavior |
| `src/components/listing-form.tsx` | Create/edit form, validation, image previews, upload limits |
| `src/components/listing-detail.tsx` | Listing photos/details, seller contact, reporting and blocking |
| `src/components/inbox.tsx` | Participant-only messages and purchase request controls |
| `src/components/purchase-confirmation.tsx` | Buyer/seller handoff and payment acknowledgments, failed-meetup resolution |
| `src/components/profile.tsx` | Account ID and name, sign-out, own listings, blocked students and safety guidance |
| `src/components/google-sign-in.tsx`, `src/lib/google-identity.ts` | "Continue with UC Davis Google" (Google Identity Services), the exchange with `/api/auth/google`, sign-in help text |
| `src/app/api/auth/google/route.ts`, `src/lib/google-signin-server.ts`, `src/lib/google-signin.ts` | The sign-in route: Google proof checks, `googleAccounts` lookup, custom token with `ucdavis: true` |
| `src/lib/access.ts` | `hasUcDavisAccess()`, the one access check (mirrors `student()` in the rules) |
| `src/components/emulator-sign-in.tsx`, `src/lib/emulator-sign-in.ts` | Emulator-only test sign-in (left out of production builds) |
| `scripts/lock-account.mjs`, `scripts/session-check.js` | Locking/recovery script and the read-only old-session check |
| `src/lib/domain.ts` | Typed models, search/filter ranking, validation, purchase state transitions |
| `src/lib/purchase-confirmation.ts` | Shared confirmation planner, atomic Firestore updates, preview updates and timestamp restoration |
| `src/lib/firebase.ts` | Lazily initialized Firebase SDK and optional emulator connections |
| `firestore.rules`, `storage.rules` | Deny-by-default authorization and schema/upload constraints |

Firestore collections:

- `listings/{id}`: furniture data and general pickup areas. Signed-in UC Davis students can read; owners manage listings. No personal emails or exact addresses are stored in listings.
- `users/{uid}/saved`, `/skipped`, `/blocks`: private preferences; readable/writable only by that student.
- `conversations/{listingId_buyerId}`: fixed buyer/seller membership and purchase status. Participant-constrained queries use `array-contains`.
- Inbox fields on each conversation: `lastMessageId/Text/At`, `lastSenderId` (written in the same batch as a new message; the rules check they copy that message exactly) and `buyerReadAt`/`sellerReadAt` (each participant can only move their own). These power the last-message preview, newest-first sorting and the unread badge on Inbox.
- `conversations/{id}/messages`: immutable, sender-attributed messages; only participants can read. Blocking in either direction prevents sending and new request transitions.
- `reports/{listingId_uid}`: one report per student per listing, never on your own listing. Written in the same batch that adds 1 to the listing's `reportCount`; the third open report must set `hidden: true`. Students cannot read reports; admins can read them and close them as `dismissed` or `actioned`.
- `admins/{uid}`: marks a moderator. Create it by hand in the Firebase console (any field, e.g. `createdAt`); nobody can write it from the app.
- `googleAccounts/{Google account ID}`: `{ uid, email, createdAt }`, written only by `/api/auth/google`. `email` is the latest address Google proved, for support only; never use it to decide who can sign in. Never delete or edit these records: the next sign-in would get a new account, or someone else's.
- `listings.hidden` / `listings.reportCount`: hidden listings are readable only by their owner and admins, so browse queries filter `hidden == false` (composite index in `firestore.indexes.json`).
- Storage `listings/{ownerId}/{listingId}/{imageId}`: student reads, owner-only uploads/deletes; JPG, PNG and WebP content types up to 5 MB. Up to four images per listing are accepted by the UI.

Purchase requests follow `none → pending → accepted → completed`, with buyer cancellation or seller decline while pending. Only sellers accept. Acceptance atomically reserves the listing and pins the accepted conversation. After meeting in person, the buyer confirms furniture received and payment made; the seller confirms furniture handed over and payment received. Free exchanges require only the handoff acknowledgment. Each participant has a server-backed confirmation timestamp. Only the second confirmation atomically marks the request completed and listing sold, recording `completedAt` and `completedBy`. Duplicate confirmations preserve their original timestamps. The transaction adapter handles competing confirmations by retrying once when it detects that the other confirmation appeared during a rejected save.

Either participant can report a failed meetup, pausing completion. Both must choose the same resolution: resume with existing confirmations preserved, or cancel and atomically release the reservation. Cancellation is unavailable once either participant has confirmed the exchange. The latest failed meetup records its reason, reporter/time, both resolution choices and resolution time; mutual cancellation also records `cancelledAt` and `cancelledBy`. Unresolved disagreements remain reserved and can be reported through the existing listing-report tools. Blocking prevents exchange updates. Existing completed requests from the prior buyer-only flow are labeled as such rather than treated as two-party confirmations.

Preview mode uses the same transition planner and restores timestamp objects after browser storage reloads. It does not impersonate the other student or create automatic confirmations. Archiving an available listing still marks it sold without recording a confirmed purchase. No payment processing or escrow is implemented. External payments are explicitly unverified. Campus meetup locations remain owned by the separate location feature.

## Moderation (`/admin`)

Listings are hidden automatically after 3 reports from different students. Admins see a **Moderation** link (top nav on wide screens, profile page everywhere) and can:

- **Restore listing / Dismiss reports**: make it visible again and close its reports. Those students can't report it a second time.
- **Hide**: hide a reported listing before it reaches 3 reports.
- **Take down**: archive it (marked sold, stays hidden), closing its reports.
- **Hide all from seller**: hide every other listing from that seller. To stop someone from signing in, the owner locks their account ID with the locking script (see **Locking an account**); the page shows the ID.

`/admin` shows an error, not an empty list, when reported listings, trust scores, Claude's findings or flagged messages fail to load.

To make someone an admin: they sign in with UC Davis Google once and read their account ID on `/profile`; check it in person, then in Firebase console → Firestore create `admins/<that account ID>`. In the local preview, everyone can open `/admin` and reports stay in the browser.

Other safety rule: chat messages asking to ship, mail or deliver an item are rejected both in the app and by `firestore.rules`.

## User trust scoring

The trust agent is written in Python (`ml/trust/`, standard library only). It flags students who may be scamming or behaving badly, so a moderator can look at them under **People to review** on `/admin`. It never blocks, hides or restricts anyone by itself.

- **Events** (`trustEvents`, `ml/trust/events.py`): `exchange-completed`, `no-show`, `price-change-at-pickup` (agreed vs demanded price), `payment-failed`, `condition-feedback` (listed vs received condition), `safety-feedback` (felt safe?), `user-report` (reason: condition misrepresented, no-show, fake payment, price changed at pickup, aggressive). They map to soft scams (condition overstated), hard scams (no-shows, fake payment) and bad behavior (price raised at pickup, aggressive).
- **Score** (`trustScores/{uid}`, `ml/trust/scoring.py`, 0 to 100, higher is more suspicious): points per incident, halving every 90 days; the first incident of each kind counts at 60% so patterns matter more than one-offs; a report about an incident that was already recorded isn't counted twice, and one person can't stack reports; ×1.5 for accounts under 14 days (×1.25 under 30); clean exchanges earn a little credit. 50 or more = review, 25 to 49 = watch. Weights live in `TrustConfig`.
- **Where events come from:** the app posts to `/api/trust/events` (`src/app/api/trust/events/route.ts`, planner in `src/lib/trust-events.ts`) when a purchase is confirmed, a meetup fails, and when a student answers the new questions under a finished meetup in the inbox (condition received, price raised at pickup, felt safe) or uses "Report this buyer/seller". The route checks the ID token, works out the events from the conversation itself (a student can't invent a trade), writes them with fixed ids so a retry never double counts, and puts the other student in `trustQueue` so the agent rescores them.
- All trust collections are written only by trusted server code and readable only by admins (`firestore.rules`). Moderators may only record a decision on a finding or close a chat flag.

There is no real data yet, so a **simulator** (`ml/trust/simulator.py`) makes 200 fake students (70% honest, plus overgraders, no-shows, fake payers, pickup hagglers and aggressive users) and their exchanges. It's deterministic per seed and everything is tagged `demo: true`.

```powershell
python -m ml.trust.evaluation                      # offline: precision/recall per behavior type against the simulator's ground truth
python -m ml.trust.evaluation --seed 12            # a different population
python -m ml.trust.simulator --seed 3              # write a fixture to ml/artifacts/trust/sim-seed-3.json
python -m ml.trust.evaluation --input ml/artifacts/trust/sim-seed-3.json
python -m ml.trust.export_preview                  # refresh src/lib/trust-preview.json (what preview /admin shows)
python -m pytest -c ml/pytest.ini ml/tests -q
# Emulator only (while npm run dev:local runs): fill /admin with simulated people to review, then remove them
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; python -m ml.trust.seed
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; python -m ml.trust.seed --clear
```

The weights were tuned on seeds 1 to 3; `ml/tests/test_trust_simulation.py` checks them on seeds 11 to 15.

### The agent and its Claude layer

`python -m ml.trust.agent` is the part that acts on its own. Every pass it rescores each student in `trustQueue`, writes `trustScores`, then, for each student in the review or watch band whose score changed since their last review, sends Claude (`ml/trust/reviewer.py`, Anthropic SDK) their chats, the reports against them and their listings with photos. Claude writes a plain-language finding with quotes as evidence, checks each listing's stated condition against the photos and complaints, and suggests **warn**, **look closer** or **no action**. The finding lands in `trustFindings/{uid}` and shows on `/admin` under that person, with buttons for the moderator's decision. With `--chats`, a chat monitor (`ml/trust/chat_monitor.py`) also reads new messages and flags price pressure, payment scams, aggression, unsafe meetups and requests for private info into `chatFlags`, shown on `/admin` as "Messages to look at".

A person still decides everything. Nothing is warned, hidden or banned automatically.

```powershell
pip install -r ml/trust/requirements.txt          # anthropic + google-cloud-firestore
$env:ANTHROPIC_API_KEY="..."                       # needed for real reviews; --dry-run works without it
python -m ml.trust.agent --offline --chats --limit 5 --export-preview   # simulated students + fake chats, no Firestore; findings show on preview /admin
python -m ml.trust.agent --offline --dry-run      # print what would be sent, no API calls
# Against the emulator (after python -m ml.trust.seed):
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; python -m ml.trust.agent --once --chats
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; python -m ml.trust.agent --watch --chats --interval 15
python -m ml.trust.agent --watch --chats --live    # real project; uses the FIREBASE_ADMIN_* service account
```

- The simulator also writes fake chats (`ml/trust/sim_context.py`) so the Claude layer can be tested offline. They don't change the simulated events or the evaluation numbers.
- Privacy: no names, emails or ids are sent to Claude. Students appear as THEM/OTHER and conversations as letters. Student text is fenced and escaped so a message can't give Claude instructions. Because Claude reads student chats, say so in the community guidelines before turning `--chats` or reviews on for real users.
- The model is `claude-opus-5-5` by default (set `TRUST_AGENT_MODEL` to change it).
- Deploy needed (owner, as part of the approved switch-over): the `messages.createdAt` index with `firebase deploy --only firestore:indexes --project aggie-furniture-plus`, then the rules with `--only firestore:rules,storage`. Never use `--only firestore`.

## Verification

```bash
npm run typecheck
npm test
npm run build
```

Browser tests use installed Google Chrome and run in preview mode. `playwright.config.ts` starts its server with `npm.cmd` (Windows); elsewhere, start `npx next dev --hostname 127.0.0.1 --port <port>` yourself and set `PLAYWRIGHT_BASE_URL=http://127.0.0.1:<port>` before `npm run test:e2e -- --trace off`.

Emulator suites need Java 21+ and the Firebase CLI, and run in separate emulator runs:

```bash
firebase emulators:exec --project demo-aggie-furniture-plus --only firestore,storage "npm run test:rules"
firebase emulators:exec --project demo-aggie-furniture-plus --only firestore "npm run test:preferences:integration"
firebase emulators:exec --project demo-aggie-furniture-plus --only auth,firestore,storage "npm run test:signin:emulator"
firebase emulators:exec --project demo-aggie-furniture-plus --only auth,firestore,storage "npm run test:ops:emulator"
```

If the default emulator ports are in use, copy `firebase.json` to a scratch folder with other ports and absolute rules paths and pass `--config <that file>`; the tests read the hosts `emulators:exec` sets.

- `test:rules` (mock tokens): only a custom-token sign-in with the boolean `ucdavis: true` passes, in Firestore and Storage; missing, false, text or other mark values, a permanent claim on a password, Google, anonymous or phone sign-in, and an old verified-email password session are refused; the TypeScript check agrees with the rules for every case; nobody can read or write `googleAccounts`; moderator access needs the marked sign-in. Plus the existing listing, messaging, purchase, report and trust rules tests.
- `test:signin:emulator`: the route with real RSA-signed test proofs (only Google's key download is replaced, by a local server), covering every row of the checks table, a missing or blank client ID, wrong audience/issuer/key/algorithm/expiry, missing or wrong `hd`, unverified and look-alike emails, failed key downloads, a signing failure, oversized bodies, 25 simultaneous first sign-ins, changed and reused addresses, invalid lookup records, key reuse and log contents. Then real Auth-emulator sessions: renewal and the name change keep the mark, and permanent claims, added passwords or linked Google accounts get refused.
- `test:ops:emulator`: the locking script (existing, missing, deleted and recreated accounts; an added password and email removed by `--recover`, including a password with no email, confirmed through `accounts:lookup`; `--unlock` refused while a password or email remains and before the 2 h 30 min wait, and allowed after recovery; an added password can't sign in again after lock and unlock) and the old-session check under today's rules and the new ones.

The `demo-` project is isolated from production. Live Firebase behavior and deployed rules still require separate verification.

Results on 2026-12-01 (macOS, Node 24, Java 27, emulators on non-default ports), after the review fixes (redirect check, unlock rules, password check): typecheck and build pass; `npm test` 127/127; `test:rules` 30/30; `test:signin:emulator` 21/21; `test:ops:emulator` 16/16. Earlier the same day: `test:preferences:integration` 5/5 (its HTTP test only runs with `PREFERENCE_API_URL`, here against `dev:local`); Python `ml/tests` 73/73; `scripts/verify-emulator-signup.mjs` passed. Playwright (preview mode): 72 of 84 passed and 1 was flaky. Ten comparison and filter tests (`mockup-ui`, `preferences`, `redesign`, `shared-filters`) fail the same way on `main`; the eleventh failure was a bug in a new test, since fixed (onboarding, landing and marketplace specs: 29/29 on a rerun). `tests/python-preferences.integration.test.ts` fails too, but nothing it uses changed from `main` (its fixture pairs two categories, which Compare refuses).

## Current limits and remaining verification

- Live Firebase project access, deployed rules, connected uploads, and multi-user workflows require real project configuration and authenticated QA. They have not been verified.
- Browsing loads the newest 200 listings and performs keyword search/filtering locally. This is an initial bounded implementation, not full-marketplace text search. Pagination and a dedicated search index should be added as inventory grows.
- Discover prioritizes saved categories and lower prices; skips are excluded. This is explicit preference ranking, not a trained recommendation model.
- Messaging is realtime when connected, with unread badges, last-message previews, date dividers, sender names, quick replies and Enter to send (Shift+Enter for a new line). Preview conversations have no automated seller replies. There are no push or email notifications, and the other student can't see whether you've read a message.
- Accepted requests support mutual failed-meetup resolution and cancellation before either confirms. There is no automated dispute resolution or forced reservation release; unresolved exchanges need student agreement or trusted administrative review.
- Product photo URLs obtained from Firebase Storage include download tokens. Do not upload confidential images or put private information in furniture photos; tokens can be shared by recipients. Private identity information remains outside listing documents.
- Replacing listing photos does not remove old successful uploads; a retention/cleanup process is still needed. Failed partial uploads are cleaned up where possible.
- No cloud resources were provisioned, rules deployed, site published, or existing user configuration replaced.
- UC Davis Google sign-in (2026-12-01) was **not** tested with a real Google account, a real Google client, real Firebase, Safari, Firefox, a phone or an in-app browser; the server's permission to sign tokens on live doesn't exist yet. The emulator doesn't enforce every part of ending sessions or custom-token expiry. Screens at 320px and the Google button's own layout weren't checked with a real client ID.

## Imagery

The hero and eight sample furniture images were generated using the built-in imagegen tool and saved under `public/images/`. They illustrate fictional fixtures and are never seeded into Firebase. The complete file list and prompt set are in `public/images/README.md`. If an image fails, a local accessible fallback is shown. Real listings require students to upload their own accurate photos.
