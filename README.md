# Aggie Furniture Plus

A mobile-first furniture marketplace for UC Davis students. Built with Next.js App Router, strict TypeScript, Tailwind CSS, Firebase Authentication, Cloud Firestore, Firebase Storage, and Motion.

Read `SKILL.md` for environment/authentication requirements and `AGGIE_DESIGN.md` for design requirements. Neither source file was changed. Their responsibilities are complementary; the older AIC heading in the setup skill does not change the Firebase project ID.

## This branch: all PRs, the redesign and Google-only sign-in

**Status (2026-12-02): the live site runs this branch as it was at `b09bc9e`, deployed (app only) at 18:54 UTC. The commits after that aren't deployed:** the first-HTML fix for the landing, sign-in, onboarding, Sell, Inbox and dashboard pages, and the browser-test updates (see **Verification**). It is [PR #16](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/16)'s branch, `integration/all-prs-impeccable` (PR #12 at `209381d`, `main`, and the Direction C redesign from `ui/impeccable`; see `DESIGN.md`), plus PR #12's later commits: the deploy-from-main note and the Browse and Saved first-HTML fix ([PR #18](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/18) carries it up to `b09bc9e`). PR #12's branch, `claude/combine-prs-8-11-fcd43c`, merges `claude/google-only-signin` (UC Davis Google as the only way to sign in) at `922cbac`, then the price suggestions (`claude/price-suggestions-6417be`), their "What moved the price" list (`claude/price-drivers-6417be`) and the change that turns the price guide on (`claude/price-on-6417be`). Tony chose to put all PRs into one PR, #12; PR #16 adds the redesign. PR #12 was merged into `main` on 2026-12-02 at 19:36 UTC (`0d9c53a`). `main` doesn't yet have the redesign, the Google client ID in `apphosting.yaml` or the final privacy and terms text. This branch has everything in `main` plus those and merges into `main` cleanly, so don't rebase it onto `main`. Merging or deploying still needs Tony's yes. This branch carries the three changes that were first made only in an earlier live build (the Google client ID in `apphosting.yaml`, and the final privacy and terms text), so deploying it doesn't undo them.

- **Included:** the Direction C redesign, the first-HTML fix (Browse and Saved, then the landing, sign-in, onboarding, Sell, Inbox and dashboard pages), `main` (PRs #6 and #7), [PR #10](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/10) (trust scoring for AI-estimated conditions), [PR #11](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/11) (AI listing suggestions), [PR #13](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/13) and [PR #15](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/15) (whole photos), [PR #14](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/14) (trust monitoring fixes, `sentAt`, ID limits), the Google-only sign-in, the locking script and the old-session check, and AI price suggestions for sellers (turned on at launch by Tony's decision; see **AI price suggestions**).
- **Replaced:** [PR #8](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/8)'s email verification (the `send-verification` route, the "check your inbox" step, Resend, the `emailVerifications` counters) and [PR #9](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/9)'s bot check (App Check with reCAPTCHA Enterprise, the moderator bypass and `botCheckBypasses`, the refused-student contact email). Google-only sign-in replaces both. Their settings were removed from `apphosting.yaml`, `check:env` and `package.json` (`resend`). The Resend secret in Secret Manager is left alone; removing it is a separate step that needs Tony's OK.
- **Access:** every route (`/api/preferences`, `/api/trust/events`, `/api/listing-suggestions`, `/api/price-suggestion`) and the app use `hasUcDavisAccess` on the whole decoded token. `student()` in both rulesets is the Google-only rule; PR #11's `conditionSource` rules, PR #14's 128-character ID limits and `sentAt == request.time`, and PR #6's trust rules are kept.
- **Not done or not tested:** the live site, and regular Firebase sign-in (`FIREBASE_AUTH`, like live). On 2026-12-02 Tony decided no more Google sign-in testing is needed. Real Google and Firebase were tested only in a throwaway test project that uses Identity Platform: a real UC Davis sign-in passed in Chrome and Safari, and the rules, server signing and rollback tests passed. The PR description has the details. A review of the privacy policy and terms by a lawyer or UC Davis (they match the live pages, which dropped the draft notes on 2026-12-02; the privacy text covers the AI features and the trust review's current limits); the photo test for AI suggestions and condition estimates, and a passing price test for price suggestions (all three Claude features are turned on without them, by Tony's decisions); real Claude calls on the live site (the price guide's own request was live-tested locally on 2026-12-02; see **AI price suggestions**). Test results are under **Verification**.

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

**Status (2026-12-02): built and tested locally (branch `claude/google-only-signin`, merged into this branch).** It follows version 2 of the Google-only sign-in plan (kept outside the repo). On 2026-12-02 the live site was redeployed from a local folder, not a pushed branch, with Google sign-in and both rulesets. The privacy policy and terms (`/privacy`, `/terms`) match the live pages, with no draft notes and the real contact address.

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
- **`NEXT_PUBLIC_GOOGLE_CLIENT_ID`** (public) must be set at **BUILD and RUNTIME**: Next inlines `NEXT_PUBLIC_` values when it builds, even in the server route, so a build without it makes `/api/auth/google` return 503 until it is rebuilt with the value. It is in `apphosting.yaml` with the live client's ID, carried over from the live build on 2026-12-02. Without it the page says sign-in isn't set up (the emulator test sign-in still works locally).
- **Emulator test sign-in:** when `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true` in a non-production build, the sign-in step also shows "Emulator test sign-in (local only)". The page builds its own unsigned custom token with the same mark; the Auth emulator accepts unsigned tokens and real Firebase refuses them, so the server needs no shortcut. `next build` leaves this code out entirely (checked by building with the emulator flag set).
- **Moderators** start fresh: the old password accounts get no access under the new rules. After someone signs in with Google, create `admins/<their account ID from /profile>`.
- **Limits:** this proves someone controls a UC Davis Google account, not that they're a current student. There's no backup way to sign in if UC Davis blocks the app or someone loses their account. Copied sign-ins and banned people need the locking script below; ending sessions alone isn't enough. Real-Firebase behavior (token renewal keeping the mark, the server's signing permission, disabled and deleted accounts) was tested only partly, on a throwaway project, and must be retested before launch.

### Switch-over order

**Once this branch is on `main`, whoever merges it, any app or rules deploy from `main` is this switch-over.** It changes the live site to Google-only sign-in, and refuses the old password accounts. So don't deploy from `main` for any other reason until the switch-over below is done. Merging alone deploys nothing.

Every step needs Tony's yes. **Never run a bare `firebase deploy` or `--only firestore`.** Expect an outage of at least 10 minutes. Before starting, the privacy policy and terms must be live, the live Google client must exist with `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in `apphosting.yaml`, and the server account must have Service Account Token Creator on itself only. Because `apphosting.yaml` turns on the Claude features, the server account must also be able to read the `anthropic-api-key` secret, or the app build fails. **That access was granted on 2026-12-02, at Tony's instruction** (`secretAccessor` and `viewer` on that one secret only, plus `secretVersionManager` for the App Hosting service agent, the same as `resend-api-key`), so don't repeat it. Set a monthly spend limit for that key in the Anthropic Console first, because Google budget alerts don't cover Anthropic charges.

1. Count the live accounts. **Stop if there aren't exactly 2.**
2. Save both live rulesets and the current app version, and prepare the rollback version. Deploy the indexes first and wait until they're ready: `firebase deploy --only firestore:indexes --project aggie-furniture-plus`. This adds PR #14's `messages.sentAt`.
3. In a separate browser profile, run the old-session check (below) with the old password session. It should show Firestore 200 and Storage 404. Then deploy only the app: `firebase deploy --only apphosting --project aggie-furniture-plus`.
4. Tony signs in with Google in another profile or device. `/profile` should say "Signed in with UC Davis Google".
5. Deploy both rulesets straight away: `firebase deploy --only firestore:rules,storage --project aggie-furniture-plus`.
6. **Wait at least 10 minutes,** confirm the live rules match the files, then repeat the check: Firestore and Storage must both return 403. In tests, a single check a few seconds after a rules change could still get the old result.
7. Each person checks that their account ID on `/profile` matches the one `googleAccounts` record with their address.
8. Only then add moderator records (`admins/<account ID>`).
9. When everything works, remove the old moderator records, **disable** the old accounts (don't delete them) and turn off password sign-in. Check that passkeys and email links are still off.

**Rollback:** before step 5, lock any new accounts and put the old app back. After step 5, first remove every new moderator record and lock every new account, then restore both old rulesets and the old app together. Turn an old password account back on only by hand, as described under **Locking an account**. Allow 5–10 minutes for an App Hosting rollback.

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
| `src/components/browse.tsx` | Search, budget/category/condition/area filters, user-controlled sorting, saved listings, sold demo listings that have an example chat |
| `src/components/discover.tsx` | Motion drag/swipe, Save/Skip buttons, keyboard controls, reduced-motion behavior |
| `src/components/listing-form.tsx` | Create/edit form, validation, image previews, upload limits |
| `src/components/listing-detail.tsx` | Listing photos/details, seller contact, reporting and blocking, read-only example chat for sold demo listings |
| `src/components/inbox.tsx` | Participant-only messages and purchase request controls |
| `src/components/purchase-confirmation.tsx` | Buyer/seller handoff and payment acknowledgments, failed-meetup resolution |
| `src/components/profile.tsx` | Account ID and name, sign-out, own listings, blocked students and safety guidance |
| `src/components/google-sign-in.tsx`, `src/lib/google-identity.ts` | "Continue with UC Davis Google" (Google Identity Services), the exchange with `/api/auth/google`, sign-in help text |
| `src/app/api/auth/google/route.ts`, `src/lib/google-signin-server.ts`, `src/lib/google-signin.ts` | The sign-in route: Google proof checks, `googleAccounts` lookup, custom token with `ucdavis: true` |
| `src/lib/access.ts` | `hasUcDavisAccess()`, the one access check (mirrors `student()` in the rules) |
| `src/components/emulator-sign-in.tsx`, `src/lib/emulator-sign-in.ts` | Emulator-only test sign-in (left out of production builds) |
| `scripts/lock-account.mjs`, `scripts/session-check.js` | Locking/recovery script and the read-only old-session check |
| `src/app/api/listing-suggestions/route.ts`, `src/lib/listing-suggestions*.ts` | AI listing suggestions and condition estimates (PR #11; off until `claude-opus-5-6` is tested or approved) |
| `src/app/api/price-suggestion/route.ts`, `src/lib/price-*.ts`, `src/lib/py-json.ts`, `src/components/price-guide.tsx` | AI price suggestions for sellers (off until `claude-opus-5-6` is tested or approved; a port of the PC prototype's tested Python) |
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
- `aiUsage` and `aiEstimates`: AI suggestion counts and saved condition estimates (PR #11), written only by the server.
- `demoExchanges/{listingId}`: `{ listingId, buyerName, sellerName, completedAt, messages: [{ from: "buyer" | "seller", text, createdAt }] }` (times in milliseconds), a made-up chat for a sold demo listing, written only by the server (Admin SDK). Signed-in students can read them; nobody can write them from the app. The app reads them once per sign-in. Browse (and `/saved`) show sold listings that have one, marked Sold, and the listing page shows the chat read-only under "Example exchange". Discover, Compare, picks and recommendations never include sold listings. Messages are an array in the doc, never a `messages` subcollection, so the trust chat monitor never reads them. Real conversations stay participant-only. The rule only works once deployed; until then the read fails quietly and Browse works as before. Like any listing, a sold demo listing only shows if it's among the newest 200.
- `googleAccounts/{Google account ID}`: `{ uid, email, createdAt }`, written only by `/api/auth/google`. `email` is the latest address Google proved, for support only; never use it to decide who can sign in. Never delete or edit these records: the next sign-in would get a new account, or someone else's.
- `listings.hidden` / `listings.reportCount`: hidden listings are readable only by their owner and admins, so browse queries filter `hidden == false` (composite index in `firestore.indexes.json`).
- Storage `listings/{ownerId}/{listingId}/{imageId}`: students can open a photo by its path but can't list folders; owner-only uploads/deletes; JPG, PNG and WebP content types up to 5 MB. The rules can't see inside a file, so the app removes location data by redrawing each photo before upload (`src/lib/listing-photo.ts`). `firestore.rules` only accepts listing photos from the seller's own folder in this bucket. Up to four images per listing are accepted by the UI.

Purchase requests follow `none → pending → accepted → completed`, with buyer cancellation or seller decline while pending. Only sellers accept. Acceptance atomically reserves the listing and pins the accepted conversation. After meeting in person, the buyer confirms furniture received and payment made; the seller confirms furniture handed over and payment received. Free exchanges require only the handoff acknowledgment. Each participant has a server-backed confirmation timestamp. Only the second confirmation atomically marks the request completed and listing sold, recording `completedAt` and `completedBy`. Duplicate confirmations preserve their original timestamps. The transaction adapter handles competing confirmations by retrying once when it detects that the other confirmation appeared during a rejected save.

Either participant can report a failed meetup, pausing completion. Both must choose the same resolution: resume with existing confirmations preserved, or cancel and atomically release the reservation. Cancellation is unavailable once either participant has confirmed the exchange. The latest failed meetup records its reason, reporter/time, both resolution choices and resolution time; mutual cancellation also records `cancelledAt` and `cancelledBy`. Unresolved disagreements remain reserved and can be reported through the existing listing-report tools. Blocking prevents exchange updates. Existing completed requests from the prior buyer-only flow are labeled as such rather than treated as two-party confirmations.

Preview mode uses the same transition planner and restores timestamp objects after browser storage reloads. It does not impersonate the other student or create automatic confirmations. Archiving an available listing still marks it sold without recording a confirmed purchase. No payment processing or escrow is implemented. External payments are explicitly unverified. Campus meetup locations remain owned by the separate location feature.

## Moderation (`/admin`)

Listings are hidden automatically after 3 reports from different students. Admins see a **Moderation** link (top nav on wide screens, profile page everywhere) and can:

- **Restore listing / Dismiss reports**: make it visible again and close its reports. Those students can't report it a second time.
- **Hide**: hide a reported listing before it reaches 3 reports.
- **Take down**: archive it (marked sold, stays hidden), closing its reports.
- **Hide all from seller**: hide every other listing from that seller. To stop someone from signing in, the owner locks their account ID with the locking script (see **Locking an account**); the page shows the ID.

`/admin` shows an error, not an empty list, when reported listings, trust scores, Claude's findings, flagged messages or reports about AI-estimated conditions fail to load.

To make someone an admin: they sign in with UC Davis Google once and read their account ID on `/profile`; check it in person, then in Firebase console → Firestore create `admins/<that account ID>`. In the local preview, everyone can open `/admin` and reports stay in the browser.

Other safety rule: chat messages asking to ship, mail or deliver an item are rejected both in the app and by `firestore.rules`.

## User trust scoring

The trust agent is written in Python (`ml/trust/`). Scoring, the simulator and evaluation use only the standard library. Claude calls and Firestore also need the packages in `ml/trust/requirements.txt`. The agent flags students who may be scamming or behaving badly, so a moderator can look at them under **People to review** on `/admin`. It never blocks, hides or restricts anyone by itself.

- **Events** (`trustEvents`, `ml/trust/events.py`): `exchange-completed`, `no-show`, `price-change-at-pickup` (agreed vs demanded price), `payment-failed`, `condition-feedback` (listed vs received condition), `safety-feedback` (felt safe?), `user-report` (reason: condition misrepresented, no-show, fake payment, price changed at pickup, aggressive). They map to soft scams (condition overstated), hard scams (no-shows, fake payment) and bad behavior (price raised at pickup, aggressive).
- **Score** (`trustScores/{uid}`, `ml/trust/scoring.py`, 0 to 100, higher is more suspicious): points per incident, halving every 90 days; the first incident of each kind counts at 60% so patterns matter more than one-offs; a report about an incident that was already recorded isn't counted twice, and one person can't stack reports; ×1.5 for accounts under 14 days (×1.25 under 30); clean exchanges earn a little credit. Condition problems add no points if the listing uses an AI estimate and the server's records (`aiEstimates`) confirm it was made before the buyer started the chat. 50 or more = review, 25 to 49 = watch. Weights live in `TrustConfig`.
- **AI-estimated conditions:** if the server's records confirm the estimate, condition feedback isn't saved. "Condition misrepresented" reports are saved, but add no points. `/admin` always lists them under **Reports about AI-estimated conditions**, even if the seller's score is 0. Claude's reviewer is told whether the seller or Claude chose the rating. Without a matching record, the rating counts as the seller's own. A record can't show whether the photos are of the real item, or which rating the buyer saw if the seller changed it.
  - **Status (2026-12-01):** this is in [PR #10](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/10) and is also combined with other work in draft [PR #12](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/12). It hasn't been merged or deployed, and still needs a review. It has no effect until condition estimates from [PR #11](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/11) are live and turned on. It must be live before that happens.
  - **Testing:** automated tests cover the matching rules, the trust events route and scoring. The full flow with PR #11 was also tested in local emulators. It hasn't been tested on the live site, and real Claude hasn't reviewed a student with an AI-rated listing. To run the tests, use `npm test` and the `pytest` command below.
  - **Still undecided:** whether to save the rating when each chat starts and again when the request is accepted, and whether to save buyers' condition answers for AI-rated items without adding points. These don't need to hold up PR #10.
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

**Status (2026-12-01):** the **Failed reads**, **ID limits**, **Message times**, **Fake chat lines**, **Listing titles**, **Long chats**, **Answer limit**, **Long chats in reviews** and **Older chats in reviews** changes below are finished and in draft [PR #14](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/14) (branch `claude/musing-swanson-858720`). It hasn't been merged or deployed. **On 2026-12-01, Tony decided to include it in draft [PR #12](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/12)**, which now includes it. On this branch it ships with the Google-only sign-in switch-over, so the `sentAt` deploy order below follows that switch. Merging and deploying still need Tony's yes. Nothing else is in progress.

`python -m ml.trust.agent` is the part that acts on its own. Every pass it rescores the students in `trustQueue` (up to 200) and writes `trustScores`. If one of them is in the review or watch band, and they haven't been reviewed or their score or number of events has changed since their last review, it sends Claude (`ml/trust/reviewer.py`, Anthropic SDK) their chats (up to 20), the reports against them and the listings in those chats (up to 4 photos in total). Claude writes a plain-language finding with quotes as evidence, checks each listing's stated condition against the photos and complaints, and suggests **warn**, **look closer** or **no action**. The finding lands in `trustFindings/{uid}` and shows on `/admin` under that person, with buttons for the moderator's decision. With `--chats`, a chat monitor (`ml/trust/chat_monitor.py`) also reads new messages and flags price pressure, payment scams, aggression, unsafe meetups and requests for private info into `chatFlags`, shown on `/admin` as "Risky messages".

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
- **Failed reads:** if a student's data can't be read, the agent logs the error, carries on with the other students and tries that student again on the next pass. If it can't put the student back in the queue, only its log shows it. If a chat check fails, for example because of a network error, only the messages it was checking are tried again on the next pass. If the chat can't be read, all its new messages are. Two failures aren't retried:
  - **A failed Claude review:** the student isn't reviewed until a new event puts them back in the queue.
  - **A chat check answer that can't be used:** Claude might refuse, for example, or its answer might be cut off. The messages in that check (up to 30) stay unchecked, and only the agent's log shows it. Asking again would cost money and probably fail too.
- **ID limits:** `firestore.rules` limits the IDs of new listings and messages to 128 characters. The app's own IDs are 36 characters long. Trust event IDs include the listing ID, so a very long one can go over Firestore's 1,500-byte limit and stop some events from being saved, including some condition reports. Existing listings with long IDs can still be edited, but they can still have this problem. The live data hasn't been checked for them. Chat flag IDs that would be too long are replaced with a hash.
- **Message times:** each new message needs a `sentAt` that equals the server's time (checked in `firestore.rules`). The chat monitor uses it to find new messages, because `createdAt` comes from the sender's browser and can be wrong or faked. A message is checked on the first pass that starts at least 10 seconds after it's saved. Each pass reads up to 500 new messages and leaves the rest for later passes. The monitor needs the new `messages.sentAt` index. It no longer uses the `messages.createdAt` collection-group index, but that index stays for now so the switch doesn't remove anything. Messages without `sentAt` still give Claude context, but aren't checked as new.
- **Fake chat lines:** a message with a line break, or a made-up message ID, could look to Claude like something the other student wrote. Line breaks in student text are now replaced with ⏎, so each message stays on one line. Chat checks use the labels `m1` to `m40` instead of real message IDs, but flags are still saved with the real ID. Claude is also told that only the start of a line says who wrote it. Students can still type something that looks like another message in the middle of a line.
- **Listing titles:** a quotation mark in a listing title could add fake details to a review, such as a different `stated_condition`. A title could also add instructions outside the part of a chat check marked as student text. Quotation marks in student text are now replaced with ” (so 60” still means inches). In chat checks, the title is now inside a `<listing>` tag. Both prompts tell Claude that students wrote the titles.
- **Long chats:** each chat check only included the latest 40 messages, so a new message with 40 or more after it was never checked. Longer chats are now split into several Claude calls, so each pass checks every new message exactly once. Each call shows up to 40 messages and checks up to 30 of them. The rest give Claude context, including at least 10 earlier messages if there are that many. If all of a chat's new messages are among its latest 30, it's still one call with the latest 40. Long chats cost more: 500 new messages in a row in one chat now take 17 calls instead of 1. There's no spending limit, but each call checks at least one message, so a pass can't make more calls than it has messages to check (up to 500 new ones, plus any being tried again).
- **Answer limit:** in each chat check, Claude's thinking and answer share a token limit. At 4,000, flagging many messages in one call could cut the answer off, and then none of that call's messages were flagged. The limit is now 16,000, the same as for reviews. Going much higher would need streaming. Claude can't see the limit, so checks that use less than 4,000 tokens cost the same as before. Others can use up to four times as many thinking and answer tokens. An answer that goes over 16,000 is still cut off and isn't retried (see **Failed reads**).
- **Long chats in reviews:** reviews only included the latest 30 messages from each chat, so a student could push evidence out by sending 30 more. They now include whole chats, up to 480,000 bytes of chat text in total. That's about the most plain text a review could include before. Emoji and line breaks take more bytes, so they could make reviews much bigger than that, but not anymore. Longer chats can use the space that short ones don't need, but they can't push out another chat. A chat that still doesn't fit keeps its start and end, so newer messages can't push out its start. Each has at least 12,000 bytes of space, so even the longest chats always keep their first and last message. Claude sees a line like `[Messages left out: 12]` where the gap is. The agent adds the total to the start of the review's caveats on `/admin`, whatever Claude says. Reviews with more than 30 messages in a chat usually cost more than before, but the most a review's plain-text chats can cost is about the same.
- **Older chats in reviews:** reviews only included 8 chats: those with reports or other evidence first, then the newest. A student could push out an older chat by starting newer ones. They could also leave out a new chat by faking an old `createdAt`, which comes from the buyer's browser. Reviews now include up to 20 chats, ordered by when Firestore created them, which can't be faked. Chats with evidence still come first, and the rest use the space that's left. If either group doesn't fit, half of its space goes to the newest chats and half to the oldest (if it's an odd number, the newest get one more). Claude sees how many chats were left out, and the agent adds that number to the review's caveats on `/admin`. About half of the simulated students up for review have more than 8 chats, but none has more than 20, so their reviews now include every chat. This makes the text of their reviews about 20% longer on average. Each review also reads more from Firestore.
- **Deploy order for `sentAt`: the wrong order stops chat messages from sending.** The old rules reject messages from the new app, and the new rules reject messages from the old app, including tabs opened before the update. Don't deploy with `--only firestore`, which would publish the final rules too early. These changes go live with the sign-in change:
  - **With the Google-only sign-in switch-over (this branch):** the switch deploys the app and then both sets of rules a few minutes later. Both happen within its planned outage, which locks out the old password sessions anyway. Skip step 2's temporary rules, deploy the `messages.sentAt` index with its other indexes, and include this branch's rule changes in its new rules.
  - Also stop and restart the chat monitor as in step 3.
  1. Deploy the indexes with `--only firestore:indexes`, and wait until they're ready.
  2. Make a temporary copy of the rules **that are live now**, not the ones on `main`. Change only the message rule: add `'sentAt'` to its `hasOnly` list, then add `&& request.resource.data.get('sentAt', request.time) == request.time`. Deploy it with `--only firestore:rules`. Both apps can then send messages, and fake times are still rejected.
  3. If the chat monitor is running, stop the old version, then start the new one. It ignores the old saved position and starts from now. Messages sent between this restart and the app deploy have no `sentAt`, so the monitor doesn't check them.
  4. Deploy the app, and give students time to refresh their open tabs. In the Google switch-over, this is its app deploy (switch-over step 3).
  5. Deploy the final rules, with this branch's message rule. In the Google switch-over, this is switch-over step 5, when both sets of rules are deployed together. Until then, messages from old tabs have no `sentAt`, so the new monitor doesn't check them.
- **Tests:** `python -m pytest -c ml/pytest.ini ml/tests -q` uses a fake Claude client, so it makes no paid calls. Four of the tests also need `google-cloud-firestore` and the Firestore emulator, and are skipped without them. To include them, set `FIRESTORE_EMULATOR_HOST` as shown above while `npm run dev:local` runs. Each one uses its own new `demo-trust-test-*` project, so your other emulator data doesn't change. The security tests under **Verification** cover the ID limits and `sentAt`.
- **Known problems (not fixed):**
  - **Reviews can miss the middle of a very long chat:** a student can still hide a message by sending a lot of text both before and after it. Each side needs about 12,000 to 240,000 bytes, depending on how much space the other chats use. Nothing is left out unless the review's chats add up to more than 480,000 bytes. The caveats say how many messages are missing, but not what they say.
  - **Reviews can miss chats if there are more than 20:** a student can still hide a chat without evidence by having at least 10 older and 10 newer ones. The more chats have evidence, the fewer it takes, and if 19 or more do, newer chats alone are enough. The caveats say how many chats are missing, but not which ones.
  - **Some errors still stop the agent**, even with `--watch`. Examples are failing to save a finding, read the queue, find new messages, or read or save the chat monitor's position. If a finding can't be saved, that student and everyone still waiting for a review have already left the queue. They aren't reviewed until a new event puts them back.
  - **`--limit` and `--dry-run` with `--once` or `--watch`** still save scores and remove students from the queue. Students they skip aren't reviewed until a new event puts them back.
  - **Repeat cost:** if a check's flags can't be saved, the next try pays for that check again. If the agent stops before it saves its position at the end of a pass, the next run pays for all of that pass's checks again.
- **Not tested with these changes:** the `messages.sentAt` index and the deploy order on the live project (the app and rules combinations were only tested on the emulator), and real Claude calls.
- Privacy: the agent doesn't add names, emails or user IDs to the text it sends to Claude. In reviews, students appear as THEM/OTHER and conversations as letters. In chat checks, students appear as BUYER/SELLER. Some identifying details can still be sent: anything students type in chats, report notes and listings, and the photo links in reviews, which contain the seller's user ID, the listing ID and an access token. Student text is marked as data. Its `<`, `>` and quotation marks are replaced so it can't close the tags or quotes around it. That doesn't guarantee that Claude ignores instructions in it. Because Claude reads student chats, say so in the community guidelines before turning `--chats` or reviews on for real users.
- The model is `claude-opus-5-6` by default (set `TRUST_AGENT_MODEL` to change it). It needs 30-day data retention on the Claude account: an account with zero data retention gets a 400 error. An answer that never matches the JSON schema (`schema_enforcement_failed`) is treated like a cut-off one.
- Deploy needed (owner, in the approved switch-over only): the new rules go out with the Storage rules in the Google switch-over (see **Sign-in: UC Davis Google only**). Don't use `--only firestore`. Deploy the `messages.sentAt` index the chat monitor queries with `firebase deploy --only firestore:indexes --project aggie-furniture-plus`, before the app (step 1 of the `sentAt` deploy order above).

## AI listing suggestions

Sellers can ask Claude to suggest a title, category, description and condition from their photos. **Both parts are off since the move to `claude-opus-5-6` (2026-12-22):** `AI_LISTING_DETAILS` is `off` in `apphosting.yaml`, and `CONDITION_TESTED_MODELS` is empty. Tony had turned them on for `claude-opus-5-5` without the photo test (2026-12-02). Run the photo test on the new model, or get a new decision, before turning them back on. Preview mode never uses it. Without it, sellers fill in the form themselves.

**What sellers see:** a short title, a category and a description of up to 5 short bullets, which they can use or copy. With condition estimates on, they also see a suggested condition and any reasons for it. They can change or ignore every suggestion. Claude never suggests a price, size or pickup area.

**These changes apply even when AI is off:**
- Sellers must choose a condition for each new listing. None is preselected.
- Listing pages tell buyers to inspect the item before they pay.
- Sellers can't change the condition once an item is reserved or sold. The form blocks this, and the new Firestore rules also enforce it once they're deployed.

**Status (2026-12-01)**
- **Built:** the full feature is in [PR #11](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/11) and is also combined with other work in draft [PR #12](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/12). It hasn't been merged or deployed. The AI features start with the switch-over's app deploy.
- **Tested:** automated tests use fake Claude replies (see **Verification**). Six real calls also worked in a local copy, but that's too few to show accuracy.
- **Before merging:** it still needs a review, and the team needs to agree on the three changes above.
- **The photo test still hasn't been run on any model,** so nothing shows how accurate the ratings are, and an untested rating could be too high. A seller who accepts Claude's rating can't get trust points over that condition. Run the test when items are ready: it needs items, the owners' written permission, people to rate the items and approval for paid calls. If condition passes, add `claude-opus-5-6` to `CONDITION_TESTED_MODELS` and deploy the app. **Title, category and description suggestions:** sellers review every suggestion. On 2026-12-02, at Tony's instruction, the live server account was given read access to the saved key (that secret only). `claude-opus-5-6` needs 30-day data retention on the Claude account, so an account with zero data retention gets a 400 error.
- **Condition estimates also need the new rules live,** because they allow `conditionSource`. The switch-over deploys them right after the app. [PR #10](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/10)'s trust fix, which handles AI estimates, is already part of this PR.
- **Not tested:** real calls for items with obvious wear, calls with several photos or a fallback model, signed-in use on the live site, Safari, and real screen readers.
- **Not included:** price suggestions. They're a separate feature (see **AI price suggestions**).

| Feature | How to turn it on |
|---|---|
| Title, category and description | Set `AI_LISTING_DETAILS` to `on` in `apphosting.yaml` and deploy the app. The key is already set there, and the server can already read it. |
| Condition estimates and the photo check | Add `claude-opus-5-6` to `CONDITION_TESTED_MODELS` in `src/lib/listing-suggestions-server.ts` and deploy the app. The key is already in `apphosting.yaml`. Read **Saved estimates** and the three limits first. |

- **Keep the key on the server.** Never put it in a `NEXT_PUBLIC_` variable or commit it. `npm run dev:local` clears every setting named in `.env.local`, even if it's also set in the terminal. To use a local value, remove that name from `.env.local`, then set it in the terminal.
- **Daily limits (UTC):** 10 calls per student and 100 for the whole site. Failed calls count. Only the counts are saved, in `aiUsage`. The server only accepts JPEGs up to 1 MB and 1,200 pixels on each side. If many students make calls at the same moment, some may be told that suggestions aren't available. They can still fill in the form, and the limits still hold. About 10 accounts could use up the whole site's limit for the day.
- **Privacy:** small JPEG copies without location data are sent only when the seller taps **Suggest details** (or **Get AI estimate**), or when they publish or save new photos with the photo check on. Sellers can tick **Skip photo check** before publishing. If they tap Skip during the check, change photos or leave, any photos that haven't been sent won't be. Photos that were already sent can't be recalled, the call may still be charged, and its rating may still be saved. The app doesn't save or log the copies. From Claude's replies, it only saves ratings of Like new, Good or Fair (see below). Before turning this on, check how long API data is kept for the team's Claude account.
- **The new rules must be live before condition estimates are turned on.** They allow `conditionSource` and lock the condition once an item is reserved or sold. While condition estimates are off and no listing has the field, the app works with the old or new rules. If the new rules go live first, changing a locked condition in the old app shows a permission error. A rules deploy also switches sign-in to UC Davis Google only, so it happens only in the switch-over: deploy both rulesets together there (see **Sign-in: UC Davis Google only**). Keep the field in the rules while any listing uses it. Otherwise, updates to those listings will fail.
- **Saved estimates:** the rules can't prove that Claude chose a rating, so someone could bypass the form and mark their own rating as an AI estimate. To catch this, the server saves each Like new, Good or Fair rating in `aiEstimates` before the seller sees it. Each record has the listing's ID, the seller's ID, the rating and the time. Nobody can read or change these records in the app, and they aren't deleted automatically. **Don't skip trust points for an AI estimate unless it has a matching record from before the buyer started the chat.** Otherwise, a seller could get one after a complaint. Never use these records to question a rating the seller chose.
- **Meeting before the chat:** if a seller meets a buyer before their chat starts, they could get an AI rating in between. These records can't detect that.
- **Misleading photos:** these can still work. A record shows that Claude gave the rating, not that the photos show the real item. A seller could use photos of a nicer item, or keep trying until they get a better rating.
- **Changed ratings:** a record doesn't show which rating the buyer saw. While an item is available (including after a cancelled meetup, or if a request is never accepted), a seller could switch to an older AI rating to avoid points. Changing the rating then can also cost an honest seller this protection. Saving the rating when each chat starts and again when the request is accepted would help, but scoring would still need a rule for changes in between. It also wouldn't show what the buyer saw if they met before the request was accepted, or if it never was.

**When a request fails,** the seller sees the same short message, and the server logs one line with a fixed reason. On the live site, search the App Hosting server log for `listing-suggestions:`. Photos, replies, tokens, account IDs and error text are never logged, and a request that works logs nothing.

| `listing-suggestions: failed (<reason>)` | What happened |
|---|---|
| `no-token`, `bad-token`, `not-ucdavis-google` | Not signed in, an expired sign-in, or one that isn't UC Davis Google |
| `auth-unavailable` | The server couldn't check the sign-in, because its Firebase setup isn't working |
| `switched-off` | Both features are off |
| `bad-body`, `body-too-large`, `request-error` | The photos weren't valid, were too large, or couldn't be read |
| `student-limit`, `site-limit`, `usage-error` | A daily limit was reached, or the count couldn't be saved |
| `claude-call-error, status <number>` | The API refused the call. 400 can mean no credit or no 30-day data retention, 401 a bad key, 429 a rate limit, and 529 a busy API |
| `claude-call-error` | A timeout (45 seconds) or a network problem |
| `refused`, `cut-off`, `schema-failed`, `not-finished`, `bad-reply` | Claude declined, ran out of tokens, didn't match the reply format, stopped for another reason, or sent a reply that couldn't be used |
| `reply-error`, `save-estimate-error` | Reading the reply failed, or the rating couldn't be saved in `aiEstimates` |
| `aborted` | The seller skipped or left |

**Hosting:** the key is already saved in Secret Manager as `anthropic-api-key`, so don't create another secret. The live site's backend was given access on 2026-12-02 with `firebase apphosting:secrets:grantaccess anthropic-api-key --backend aggie-marketplace --location us-central1 --project aggie-furniture-plus`, so don't repeat it. The settings below are already under `env:` in `apphosting.yaml`, and they take effect with the next app deploy, which is the switch-over's step 3 (`firebase deploy --only apphosting --project aggie-furniture-plus`). Never put the key itself in that file. To turn AI off, remove both settings and deploy only the app again.

```yaml
  - variable: ANTHROPIC_API_KEY
    secret: anthropic-api-key
    availability:
      - RUNTIME
  # Currently "off" in apphosting.yaml, until claude-opus-5-6 is tested or approved. Use "on" to turn it on.
  - variable: AI_LISTING_DETAILS
    value: "on"
    availability:
      - RUNTIME
```

### Photo test

Sort the photos into folders by rating, category and item, such as `Good/Seating/blue-chair/front.jpg`. The rating folders are `Like new`, `Good`, `Fair` and `worse-than-fair`. Photos must be JPG, PNG or WebP, 1-4 for each item.

`scripts/test-condition-ratings.mjs` compares Claude's ratings with ratings that two people agreed on in person. The final test needs exactly 40 items, with at least 8 of each rating and 6 in each category, so always giving the same answer can't pass. Use different items to adjust the prompt. Keep the items, photos and results outside any git folder, and get the owners' written permission first. The file format is at the top of the script.

```powershell
# Only checks the items and shows the estimated cost. Nothing is sent.
node scripts/test-condition-ratings.mjs C:\path\to\photos
# Makes paid calls. Needs ANTHROPIC_API_KEY in this terminal.
node scripts/test-condition-ratings.mjs C:\path\to\photos --run --out C:\path\to\results.json
```

**Start with a folder that holds one item.** That's a single paid call of a few cents, and it shows whether the key, credit and data retention work with the model. If the API refuses the first call, the script stops and shows why.

It tests only the model the site uses, unless you add `--model`. The photos are prepared the way the seller form does it. The summary lists each item that didn't match, and how many replies took longer than the 15 seconds that publishing waits.

To pass the condition test, at least 32 of the 40 ratings must match, with no more than 2 too high. To pass the suggestions test, at least 38 categories must be correct. A person must also check every title and description for made-up details. If the model, effort, rating guide, prompt or photo settings change, clear `CONDITION_TESTED_MODELS`, turn off detail suggestions, and test again with new items.

## AI price suggestions

Sellers can ask Claude for a rough price guide while they write a listing. Preview mode never uses it.

**Tony decided it can be turned on** (2026-12-02, after being told it hadn't passed its price test): "it is fine to turn on the claude features -- we need to test and ensure that they work."
- **That was for `claude-opus-5-5`. The guide is off since the move to `claude-opus-5-6` (2026-12-22)**, until it passes a new test or gets a new decision.
- **In code:** `PRICE_TESTED_MODELS` is empty. Add `claude-opus-5-6` to turn the guide on.
- **In hosting:** `apphosting.yaml` already sets `AI_PRICE_SUGGESTIONS=on` and binds `ANTHROPIC_API_KEY` to the `anthropic-api-key` secret (Tony's decision, 2026-12-02).
- **In production,** it turns on once that list has the model and an app deploy lands, which happens in the switch-over. The server account can already read that secret (access granted on 2026-12-02). Each step needs Tony's yes.

**What sellers see:** a **Suggest a price** button below the description. It shows a typical price, a range and Claude's short reason, and says it's a rough guide that hasn't been checked against Davis prices. It never fills in the price field. The guide isn't saved, isn't on the listing and is never shown to buyers.

Under the reason, a **What moved the price** list shows the details Claude says moved the price most (its `drivers`), in Claude's order. Tony decided sellers should see them ("Yes, show them"). Each line has three parts:
- a plain-English name for the record field, such as "Condition in photos"
- its effect: "pushes it up", "pushes it down" or "makes the range wider"
- Claude's short note

For example: "Condition in photos: pushes it down (visible stain on the seat)". The notes are shown as plain text on one line. **App rule:** each note is cut to 100 characters, ending in "…".

**How it works:** it runs the PC prototype's tested chain exactly. Each request makes 2 Claude calls (`claude-opus-5-6`, effort high; the prototype was tested on `claude-opus-5-5`):
1. Claude reads nine fixed-choice details from the seller's title and description (`t2Prompt`). `check` cleans the reply.
2. Each detail gets a confidence of 0.7, and an age of 0 becomes unknown (`personPart`). They're merged with a blank photo part into the 15-field record.
3. The pricing call (`pricing_agent.md`) gets only that record. In route (d), it also gets the seller's first photo.

The reply must pass the hand-off's `parse_reply` and `validate_suggestion`, and every price must be finite. If it doesn't, even after the one retry below, the seller sees nothing.

**One retry (Tony's decision, 2026-12-02):** when a reply finishes normally but fails its checks, the server sends that one call again, with exactly the same request.
- **What's retried:** a details reply that isn't a JSON object, or a pricing reply that fails `parse_reply`, `validate_suggestion` or the finite-price rule.
- **What isn't:** a Claude call that threw (an API error, a timeout or a network problem), a refused or cut-off reply, a reply from an untested model, and anything after the seller has left. The Claude client still has `maxRetries: 0`.
- **Once per request.** A request makes at most 3 Claude calls: its 2, plus one retry of either. If the retry fails too, for any reason, the request fails.
- **Cost:** the calls that failed are paid for either way. The retry adds one call to a request that would otherwise have failed: about $0.03 for the pricing call, or about $0.01 for the details call. Without it, the seller's own second try is a whole new request, which measured $0.036–0.043 on 2026-12-02 and uses one more of their 10 for the day.
- **Limits:** the retry belongs to the request that was already counted, so it isn't counted again in `priceUsage`.
- **What the seller sees:** nothing new. "Claude is working out a rough price…" stays up for one more call, then the guide shows, or the usual message if the retry failed. (A request with no retry took about 13 seconds in the live check.)
- **The tested request is unchanged,** so `PRICE_TESTED_MODELS` didn't need clearing. A guide shown after a retry comes from the same prompts, model and settings.
- **Not known:** whether this would have fixed the failure seen on the live site on 2026-12-02. It wouldn't if that was a refusal, a cut-off reply or an API error. The log below will show which.

**When a request fails,** the seller sees the same short message as before, such as "Price guides aren't available right now. You can still choose your own price." The server also logs one line for each failed request, with `console.warn`:

`price-suggestion: failed (<reason>)`

- **The reason is a fixed code** set in `handlePriceRequest`, so the server log shows which exit was taken. On the live site, search the App Hosting server log for `price-suggestion:`.
- **A Claude call that throws also logs the API's HTTP status,** if the error has one. For example: `price-suggestion: failed (pricing-call-error, status 529)`.
- **A retry logs `price-suggestion: retrying (<reason>)`,** with the same codes. So a reply that failed its checks stays in the log even when the retry works and the seller gets a guide. If the retry fails as well, a `failed` line follows.
- **Only codes are logged.** The title, description, photo, replies, prices, sign-in token, API key, account ID and error text never are.
- **A guide that works first time logs nothing.**

| Reason | What happened | Status sent |
|---|---|---|
| `no-token`, `bad-token` | Not signed in, or the sign-in has expired | 401 |
| `not-ucdavis-google` | Signed in, but not through UC Davis Google | 403 |
| `auth-unavailable` | The server couldn't check the sign-in, because its Firebase setup isn't working | 503 |
| `switched-off` | The feature is off: no key, the switch isn't `on`, or `PRICE_TESTED_MODELS` doesn't list the model | 503 |
| `bad-body`, `body-too-large` | The body wasn't a valid title, description and photo, or was too large | 400, 413 |
| `request-error` | Reading the body threw | 503 |
| `aborted` | The seller left before it finished | 503 |
| `student-limit`, `site-limit` | A daily limit was reached | 429 |
| `usage-error` | The count in `priceUsage` couldn't be saved | 503 |
| `details-call-error`, `pricing-call-error` | That Claude call threw: an API error (with its status), a timeout or a network problem. A timeout has no status, and its request takes at least 45 seconds | 503 |
| `details-refused`, `pricing-refused` | Claude declined to answer (`stop_reason` is `refusal`) | 503 |
| `details-cut-off`, `pricing-cut-off` | The reply hit `max_tokens` | 503 |
| `details-not-finished`, `pricing-not-finished` | The reply stopped for any other reason | 503 |
| `details-untested-model`, `pricing-untested-model` | A model that isn't in `PRICE_TESTED_MODELS` answered | 503 |
| `details-parse` | The details reply wasn't a JSON object. Retried once | 503 |
| `pricing-parse` | The pricing reply wasn't exactly one JSON object. Retried once | 503 |
| `pricing-invalid-keys`, `pricing-invalid-prices`, `pricing-invalid-reason`, `pricing-invalid-drivers` | The pricing reply failed `validate_suggestion` on that part (the first one that failed). `pricing-invalid-prices` also covers a price that isn't finite. Retried once | 503 |
| `details-reply-error`, `pricing-reply-error` | Reading that reply threw | 503 |

**Files:**
- `src/lib/price-record.ts` ports `feature_record.py`.
- `src/lib/price-features.ts` holds the text-details instruction, `check`, `personPart` and `pricingMessage`.
- `src/lib/price-prompts.ts` has the two pricing prompts, word for word.
- `src/lib/py-json.ts` copies Python's JSON, rounding and whitespace rules, so the prompt text matches the tested one byte for byte.

**Status (2026-12-02)**
- **Built** on its own branch from PR #12's head, then merged into PR #12's branch. It isn't deployed.
- **Behaviour tested:**
  - **Unit tests:** stand-in Claude replies, the prototype's 32 Python tests ported, and parity tests against the Python's own output for made-up inputs.
  - **A live test of this app's own request on 2026-12-02,** approved by Tony and under $2, using real calls and local emulators only. It produced **9 guides with 0 misses**: 8 of the AI demo listings and 1 made-up listing.
  - **Browser checks, all passed:** the guide, drivers and note show; the price field never changes; editing the title hides the guide; the switch off, an empty tested list and both daily limits show nothing; and nothing is saved.
  - **This is a test of behaviour, not accuracy.**
- **Accuracy:** on 142 held-out 2023 Northeast Craigslist listings, the prototype's app-route test (route d, with Claude reading the details itself) had **about 50% typical error, about 12% low**. **The plan's 40% limit wasn't met, and there's no Davis check.**
- **Not tested:** accuracy on Davis prices, the live site, phones, Safari and screen readers.
- **Failures on the live site:** in a check on 2026-12-02, 1 of 3 requests returned 503, and a second try worked. The cause isn't known, because nothing was logged then. The failure log and the one retry above were added for this, on the branch `claude/price-guide-failure-logging`. **They aren't deployed,** and they have only been tested with stand-in Claude replies.
- **Route:** `PRICE_ROUTE` is route (d), with one photo.
  - In the prototype's comparison on 2023 listings, route (d) was clearly better than route (c), which ran about 30% low.
  - The app-route test confirmed route (d). Route (c) is still supported.
- **Range wording:** the guide shows "range $L–$H" and makes no claim about how often the price falls in it. Claude was asked for an 8-in-10 range, but its range held 72% of prices.
- **Drivers:** shown since Tony's decision. This is display only: the prompts, mapping, request, route and checks are unchanged, so `PRICE_TESTED_MODELS` didn't need clearing. The labels are `FIELD_LABELS` and `EFFECT_LABELS` in `src/lib/price-suggestions.ts`.
- **Price type and market:** set in `priceContext()` as "asking price" and "Davis, California, <current month>". Tony chose 'Asking price' (2026-12-02). The Davis context is still untested: the PC tested 'US north-east, autumn 2023'.

| Feature | How to turn it on |
|---|---|
| Price guide | Add `claude-opus-5-6` to `PRICE_TESTED_MODELS`, then deploy the app. `ANTHROPIC_API_KEY` and `AI_PRICE_SUGGESTIONS=on` are already in `apphosting.yaml`; the server can already read the key. Each step needs Tony's yes |

- **Daily limits (UTC):** 10 requests per student and 100 for the whole site.
  - They're counted in `priceUsage`, separately from listing suggestions' `aiUsage`.
  - Each request is 2 Claude calls, or 3 with its one retry, so the site can make up to 300 a day. It was 200 before the retry, and it only passes 200 if retries happen. A retry isn't counted again. Failed requests count.
  - No rules change is needed, because Firestore's last rule already blocks students from the counts.
- **Privacy:**
  - **Sent, only when the seller taps the button:** the title and description, plus a small copy of the first photo in route (d).
  - **Never sent:** the seller's price, area, category, condition, dimensions, account details or the real listing ID. The record always uses `listing-1`.
  - **Saved:** only the counts.
- **Clear `PRICE_TESTED_MODELS`** whenever any of these change:
  - the model or effort
  - either prompt or the mapping
  - the route, the context or the photo settings
- **Parity fixtures:** `tests/fixtures/price-handoff/make_parity.py` makes `parity.json` from the hand-off's Python. Its header explains how.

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

The AI form browser tests also need the emulators, because preview mode never uses AI. They sign in with the emulator test sign-in, use fake Claude replies and block every non-local request. Start `npm run dev:local` in one terminal, then run `E2E_EMULATORS=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 npx playwright test listing-suggestions.spec.ts --trace off` in another. The example chat browser test runs the same way with `demo-exchanges.spec.ts`; it writes a sold listing and its example chat straight to the Firestore emulator.

The Python tests: `python -m pytest -c ml/pytest.ini ml/tests -q` (needs pytest; the tests that need `google-cloud-firestore` and the Firestore emulator are skipped without them).

Results on 2026-12-02 for this combined branch (macOS, Node 24, Java 27, emulator suites in separate runs on non-default ports): typecheck and build pass; `npm test` 184/184 (including the trust route, AI suggestion and photo-test unit tests); `test:rules` 42/42; `test:signin:emulator` 21/21; `test:ops:emulator` 16/16; `test:preferences:integration` 4/4 with its HTTP test skipped, and 5/5 with it run against `dev:local`; Python `ml/tests` 146 passed, 5 skipped (no `google-cloud-firestore`); `scripts/verify-emulator-signup.mjs` passed; the AI form browser tests 23/23 against `dev:local`. Playwright in preview mode was run only for the onboarding, landing, marketplace, redesign and furniture-card specs: 40 of 41 passed. The one failure, `redesign.spec.ts` "comparison error recovery, photo fallback, focus and narrow layouts", fails the same way on PR #12's branch (`e4c12fd`). The other Playwright specs weren't run on this branch. (Fixed since: see the browser-test fixes below.)

After the price-suggestion merge (`56b1f75`): typecheck and build pass; `npm test` 256/256 (including the price tests); the AI form browser tests 23/23 against `dev:local`, with price suggestions off. The rules, sign-in, locking, preference, Python and preview browser tests weren't rerun, because the merge doesn't change their code.

After the "What moved the price" merge (`eb9e169`): typecheck and build pass; `npm test` 261/261; the AI form browser tests 23/23 against `dev:local`, with price suggestions off. The other suites weren't rerun, for the same reason.

After the price guide's turn-on merge (`68ac285`): typecheck and build pass; `npm test` 261/261; the AI form browser tests 23/23 against `dev:local`, with no API key, so the price guide stayed hidden and no paid calls were made. The other suites weren't rerun, for the same reason.

After the price type note merge (`b8e5c07`, a comment and README line only): typecheck and build pass; `npm test` 261/261; the AI form browser tests 23/23 against `dev:local`, with no API key.

After the price guide's failure log and one retry (branch `claude/price-guide-failure-logging`, from `main` at `ba78e01`): typecheck and build pass; `npm test` 277/277, up from 267 on `main`. The new tests use stand-in Claude replies. They cover every reason code, the API status, that no seller text, photo, price, token or error text is logged, and the retry: what is and isn't sent again, one retry and 3 calls at most per request, one count in `priceUsage`, and no retry after the seller leaves. No paid calls were made. The browser, emulator and Python suites weren't run, because the change is in `src/lib/price-suggestions-server.ts`, two comments in the route and the unit tests.

Condition estimates on (`abb0d0e`): a paid local test with real Claude calls (13 calls, about $0.27, emulators only) showed detail suggestions, condition estimates, the publish-time photo check, refusals and both daily limits working. Accuracy isn't tested. After merging it (`df5d447`): typecheck and build pass; `npm test` 261/261; the AI form browser tests 23/23 against `dev:local`, with no API key.

After the browser-test fixes (2026-12-02): the whole preview-mode Playwright suite passes in Chrome against `next dev`: 87 passed, 0 failed, 23 skipped (the AI form tests, which need the emulators), three runs in a row, and no test needed a retry. Typecheck and build pass; `npm test` 261/261. Before these fixes, 10 tests failed and 3 passed only on a retry, on this branch and on `main`. Every cause was in the tests, not in the app, so only `tests/e2e` changed:

- **Compare tests** (`mockup-ui`, `preferences`, `redesign`) still expected the old Compare: same-category pairs only, the "No new same-category pairs" message, and learning saved under `aggie-preferences-v1-preview-student`. They now check today's behaviour: same-category pairs first, then mixed pairs, then a repeat marked "You've seen this pair before"; "Not enough furniture matches your filters yet" with "Clear filters" when fewer than two listings match; and the per-browser storage key (`tests/e2e/preference-key.ts`). Two checks in passing tests (`mockup-ui`, `furniture-card`) read the old key, so they could never fail. They use the real key now.
- **`shared-filters`**: on the dev server, Browse briefly holds a second, hidden copy of the page (the server's streamed HTML, which React replaces and then removes within about 300 ms). Screen readers and keyboards can't reach it, and the production build's Browse page has no such copy. The tests now look only at the filter panel on screen.
- **`discover-photos`** ("comparison thumbnails"): two test listings had the same photo twice, so the test failed whenever Compare put one of them on side A. Pair order now differs per browser, so that happened in some runs and not others. Every test listing now has three different photos.
- **`purchase-confirmation`**: the test wrote its starting data while Browse was still starting up, and the app's first save could overwrite it. The data is now in place before the app starts.

After adding example chats for sold demo listings: typecheck and build pass; `npm test` 265/265; `test:rules` 43/43; `demo-exchanges.spec.ts` 1/1 against the emulators. The other suites weren't rerun.

After merging the condition estimates, the browser-test fixes and the example chats together (`19dd21b`): typecheck and build pass; `npm test` 265/265; `test:rules` 43/43 on the emulator; the AI form tests 23/23 and `demo-exchanges.spec.ts` 1/1 against `dev:local` with no API key; the whole preview-mode Playwright suite 87 passed, 0 failed, 0 flaky, 24 skipped (the 24 emulator-only tests). Preference integration, sign-in, locking and Python tests weren't rerun.

After the Browse and Saved first-HTML fix: both pages now send their header, heading, search box and filters in the first HTML. Before, the whole page sat inside the `<Suspense>` around `useSearchParams`, so nothing appeared until JavaScript loaded; Browse now reads `?q=` in a small `SearchFromUrl` component with its own boundary. In a preview build the prerendered `/browse` went from 6.5 KB with no content to 34.9 KB, and `/saved` from 6.6 KB to 15.7 KB. `tests/e2e/first-html.spec.ts` loads both pages with JavaScript off to catch the empty shell coming back, and `shared-filters` uses its plain locator again because the hidden second copy of Browse on the dev server is gone. Typecheck and build pass; `npm test` 265/265; the whole preview-mode Playwright suite 89 passed, 0 failed, 24 skipped, with the configured retries (none used) and with `--retries 0`.

After merging it into PR #12's branch (`8f716ef`): typecheck and build pass (`/browse` and `/saved` still prerender as static); `npm test` 265/265; the AI form tests 23/23 and `demo-exchanges.spec.ts` 1/1 against `dev:local` with no API key; the whole preview-mode Playwright suite 89 passed, 0 failed, 0 flaky, 24 skipped (the emulator-only tests), including `first-html.spec.ts`. Rules, preference integration, sign-in, locking and Python tests weren't rerun.

After carrying PR #12's last commits onto PR #16's branch (merge `1a4c012`, 2026-12-02): Browse and Saved keep the redesign's markup, and the first-HTML fix still works. In a preview build the prerendered `/browse` is 170 KB, with its heading, search box, filters and 68 cards (7.5 KB with no content on PR #16's `c14faaf`). `/saved` is 12.6 KB with its heading and empty state (7.6 KB). `first-html.spec.ts` now checks the redesign's headings. On Saved it checks only the heading and empty state, because the redesign hides search and filters while nothing is saved, which is always so in the server's HTML. It passes against a preview production build (no Firebase config) and fails against `c14faaf`'s. Typecheck and build pass; `npm test` 267/267; `test:rules` 43/43; `test:preferences:integration` 4/4 (its HTTP test skipped); `test:signin:emulator` 21/21; `test:ops:emulator` 16/16; Python `ml/tests` 146 passed, 5 skipped. The browser test failures are the same on `c14faaf`, so they come from the redesign, not this merge. In preview mode: 74 passed, 15 failed, 24 skipped (`c14faaf`: 72, 15 and 24, without `first-html.spec.ts`). The AI form and example chat tests against `dev:local`, with no API key: 18 passed, 6 failed, on both. The failing tests expect the old screens or sample data, for example 8 sample listings instead of 68, the condition in the listing's facts list, the old search placeholder and Sell heading, and a "Privacy policy" footer link (now "Privacy").

The final code (`a823be1`) adds the three live-only changes and removes the "older kind of sign-in" notice, with the same results. Typecheck and build pass; `npm test` 267/267; `test:rules` 43/43; `test:preferences:integration` 4/4; `test:signin:emulator` 21/21; `test:ops:emulator` 16/16; Python 146 passed, 5 skipped. `first-html.spec.ts` passes against a preview production build. The preview suite: 74 passed, 15 failed, 24 skipped. The AI form and example chat tests: 18 passed, 6 failed. All are the same failures as on `c14faaf`. Then, in a scratch copy, those tests' old expectations were updated (the new copy, the renamed Sold badge class, the condition shown outside the facts list), and preview mode ran on the original 8 sample listings. All 21 passed, so they are out-of-date tests, not app bugs.

After the first-HTML fix for the other pages (`cbf687f`, 2026-12-02): `/`, `/login`, `/signup`, `/welcome`, `/sell`, `/inbox` and `/dashboard` sent nothing until JavaScript ran (or one line of unstyled loading text, or bare grey boxes), because each page sat inside the `<Suspense>` around `useSearchParams`. On the live site that was a blank screen while the scripts loaded. Each page now sends its signed-out view with no query string, and all of them are still static. In a build with a Firebase config, which is what the live site gets, the first HTML went from 7.7 to 9.9 KB with no heading to: `/` 20.9 KB (the whole landing page), `/login` 11.6 KB (heading and sign-in panel), `/welcome` 12.3 KB (step 1), `/sell` 10.5 KB and `/inbox` 10.4 KB (header, heading and a loading state), `/signup` and `/dashboard` 10.4 KB each (header and a loading state, because neither has content a server can know).

- **How:** `useUrlParams` (`src/components/url-params.tsx`) reads the query string in a child that renders nothing and has its own boundary, so the page itself is in the HTML. A script in `<head>` (`src/lib/first-paint.ts`) runs before the first paint and marks `<html>` when the first HTML is the wrong view: this browser was last signed in as a member (a `localStorage` flag holding nothing about the student, kept true by the provider), or the query string changes the page (`/?q=`, `/welcome?step=`, `?edit=`). `globals.css` then shows a loading state instead, so a signed-in member isn't shown the landing page, the sign-in form or the header's "Sign in" links. "Create account" on `/welcome` is now a link, so it works before the scripts arrive.
- **Checked in Chrome** on a production build against the local emulators, with every script held back 2.5 seconds: over about 720 animation frames of each page load, a signed-in member saw none of those three. A signed-out visitor saw the landing page and the sign-in form from the first frame, with no loading state in between. Signing out removes the flag.
- **Limits:**
  - A member whose browser has no flag yet (everyone who signed in before this change) sees the signed-out view once, until the scripts load: the header's "Sign in" links on whichever page they open first, and the landing page if that page is `/`. That first load sets the flag.
  - The flag is also removed when Firebase can't confirm the sign-in during a visit, for example when the token check fails for a moment. That member sees the signed-out view once more on their next visit.
  - If the scripts never load, a browser with the flag stays on the loading state on `/` and `/login`. Before this change it stayed on a blank screen.
- **Tests:** `first-html.spec.ts` has 13 tests: each page with JavaScript off, the first-paint rules with the app's scripts refused, and an out-of-date flag being cleared. All 13 pass against a preview production build (no Firebase config), which is how the browser suite runs. Against a preview production build of `b09bc9e`, 10 of them fail. Against a production build with a Firebase config, which is what the live site is, 12 pass and the `/saved` empty-state test fails, and it fails the same way on `b09bc9e`: without knowing who is signed in, a connected build sends Saved's loading state, not its empty state. The `/dashboard` test is the other way round: it only fails without the fix in a build with a Firebase config (it failed against the live site), because preview draws the dashboard straight away. `first-html-member.spec.ts` needs the emulators: it signs in and checks every frame, and it fails when the member rules are taken out of `globals.css`.
- **The 21 out-of-date browser tests** were updated in two test-only commits (`6c879d7`, `6e990fb`). Browse counts now come from the sample data, tests that need a small pool start from the 8 original sample listings, and the rest follow the redesign's markup and wording. None was an app bug.
- **Results on this code:** typecheck and build pass; `npm test` 267/267; `test:rules` 43/43; `test:preferences:integration` 4/4 (its HTTP test skipped); `test:signin:emulator` 21/21; `test:ops:emulator` 16/16; Python 146 passed, 5 skipped. The preview-mode Playwright suite: 100 passed, 0 failed, 25 skipped, with the configured retries (none used) and with `--retries 0` (`b09bc9e`: 74, 15 and 24). The emulator-only browser tests, with no API key: 25 passed, 0 failed (`b09bc9e`: 18 and 6, before the member test existed).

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

**2026-12-01: Discover shows whole photos.** Swipe and Compare used to crop photos to fill the photo area, which could hide flaws near the edges. They now fit the whole photo (`object-fit:contain`) on the `--surface` background. The trade-off is that photos look smaller, with light grey bars beside them. The photo area is the same size as before. Compare keeps its 200px height on short desktop screens, so for listings with one photo, **Neither** still fits at 1440x780 and 1366x768.

**2026-12-01: Browse and listing pages show whole photos.** Browse cards and the listing page used to crop photos to fill their frames. With a tall 3:4 phone photo, only about 61% of its height showed in Browse on a laptop and 68% on the listing page, so legs, tops and bottom shelves could be cut off. Both now fit the whole photo (`object-fit:contain`) on the `--surface` background. Card and frame sizes are the same as before, so tall photos look smaller, with light grey bars beside them. The listing photo frame is also limited to 70% of the screen height, so the whole photo fits on short laptop screens such as 1440x780. Listing page thumbnails still crop.
