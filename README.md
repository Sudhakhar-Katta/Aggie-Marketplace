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
3. Create `.env.local` with the **existing web app's public configuration** from Firebase project settings (the five `NEXT_PUBLIC_FIREBASE_*` values) and the server service account (`FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`, used by `/api/preferences` and the verification email). For real sign-ups, also add the Resend values described under **Accounts**. Do not invent API keys, storage bucket names, or app IDs, and never commit or paste these values anywhere. `npm run check:env` reports which names are missing (names only).
4. Email/Password Authentication must be enabled. See **Accounts** below for what a sign-up requires.
5. Review the security rules before deploying them. `firestore.rules` and `storage.rules` must be deployed to protect the live data model. Older versions of both are live on `aggie-furniture-plus`, without the email check (see **Status** under **Accounts**). Deploy them **together** with `firebase deploy --only firestore:rules,storage --project aggie-furniture-plus`, because both check that the email is verified. Deploy index changes separately with `--only firestore:indexes`. Read the deploy order under **Accounts** first. **Do not use the live data model under permissive rules.**
6. Restart the Next.js server after changing environment values; public configuration is embedded at build time.

All five Firebase environment fields are required to enter connected mode. With configuration present, signed-out users (and non-UC Davis accounts) see the student sign-in gate, and unverified students are asked to verify their email. Live mode never seeds or mixes in sample data. `.firebaserc` sets the default project to `aggie-furniture-plus`; no global account selection was changed.

If the project has no Storage bucket, creating a listing with photos shows "Photo uploads aren't set up yet. Ask the site admin to enable Firebase Storage." instead of a raw Firebase error. Upload rules and limits are unchanged.

## Accounts

### Status (2026-12-01)

Email verification is built and tested locally, but **it isn't live**. It's in draft [PR #8](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/8). The live app was last deployed before this branch's first commit, and the live rules don't check for a verified email yet.

- **Ready:** `aggiemarketplace.com` is verified in Resend. The Resend key is in Secret Manager, and the App Hosting backend can read it.
- **Launch is blocked:** our test emails haven't been found in UC Davis inboxes, even though Resend says they were delivered. A test to Gmail arrived and passed DKIM and DMARC. We don't know the cause yet. Before launch, a test email must reach a UC Davis inbox with `dkim=pass` for `d=aggiemarketplace.com` and `dmarc=pass`. **Once this is on `main`, don't deploy the app or the rules from `main` until it's ready to launch.**
- **Being tested:** whether students could confirm their address with their UC Davis Google account instead. One account has signed in to a separate test app, but UC Davis could still block other students or the real app. This isn't approved or built.
- **Before launch, we also need to:** decide what to do about the email-link risk in [PR #12](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/12), confirm that each moderator account belongs to the right person and is secure, and choose how to merge PRs #8 to #11.
- **How to test:** `npm test` includes the email route's tests, and `npm run test:rules` checks that the rules refuse unverified accounts (see **Verification** for the emulator command). `node scripts/verify-emulator-signup.mjs` tests the whole sign-up while `npm run dev:local` is running. Run the rules tests and `npm run test:preferences:integration` in separate emulator runs. The rules tests leave a listing behind that makes one integration test fail.
- **Not tested:** a real email sent by the app, creating a link with the live service account, an App Hosting deploy with these settings, Safari and Firefox. PR #8 has this branch's test results, including what wasn't rerun after `main` was merged in. PR #12 has the results for PRs #8 to #11 combined.

### How it works

- **Members verify their email.** Anyone with an exact `something@ucdavis.edu` address (any case) and a 12+ character password can create an account, but they can't read or write any marketplace data until they open the link emailed to that address.
- Unverified accounts see "check your inbox" at `/welcome` step 3 and on `/profile`. That panel (`src/components/check-inbox.tsx`) sends the first email itself, once per browser tab. It has a resend button (60-second cooldown) and an "I've verified" check.
- `POST /api/auth/send-verification` checks the ID token, creates the link with the Admin SDK and sends it through **Resend**. The server needs `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. Emails come from `aggiemarketplace.com`, so that exact domain must be verified in Resend. On App Hosting, `apphosting.yaml` sets the sender to `Aggie Marketplace <verify@aggiemarketplace.com>` and gets the key from the `resend-api-key` secret. The code has no default for either. The domain's DMARC policy is strict (`p=reject; adkim=s; aspf=s`), so the address can't use a subdomain unless Resend signs for that same subdomain. Never prefix either with `NEXT_PUBLIC_`, and never commit the key. Without them, the route returns 503 and the student is told emails aren't set up yet and their account is saved. If Resend rejects the key or the domain (401 or 403), students get that same message. Only a successful send is reported as sent. A failed send keeps the 60-second cooldown but doesn't use up the daily limits. With the Auth emulator, the link is logged by the dev server and nothing is emailed.
- **Send limits:** each inbox gets at most 5 emails and the whole site at most 90 per UTC day, plus the 60-second cooldown. The 90 stays under Resend's free plan (100 a day, 3,000 a month); change `SITE_DAILY_LIMIT` in the route if the plan changes. Inboxes are counted by address, ignoring any `+tag`, so recreating an account doesn't reset the limit. Someone creating lots of accounts could still use up the day's 90 and block new verifications until midnight UTC. The bot check below is meant to make that harder, but it's off for now.
- **Bot check (off by default):** when it's on, the browser sends a single-use Firebase App Check token (reCAPTCHA Enterprise) with each email request, and the route checks it. This stops ordinary scripts, but not people or automated browsers, and it doesn't stop fake accounts. Preview mode and the emulators always skip it.
  - **Status (2026-12-01):** built, but off, and not merged or deployed. The code is in draft [PR 9](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/9) and the combined draft [PR 12](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/12). None of its three settings is in `apphosting.yaml`. On the live project, the App Check and reCAPTCHA Enterprise APIs aren't enabled, and the contact secret doesn't exist. **Waiting on:** the email rollout, then setup and the `report` trial. Before `enforce`, someone also has to choose who gets the contact emails and how students can reach an admin. There's also a plan, not built, to let students verify with Google. If that becomes the main way to verify, check whether the bot check is still worth turning on.
  - **Settings:** these two go in `apphosting.yaml`. The third, for the contact email, is below. `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` is public and must be set at build time. It turns on the browser side and its reCAPTCHA notice. `APP_CHECK_MODE` controls the route: unset means no check, `report` logs `send-verification: app-check <result>` but still sends, and `enforce` also refuses everything except `ok` with a 403, unless a moderator has allowed that account (see Refused students).
  - **Before turning it on:** finish the email rollout. Enable the reCAPTCHA Enterprise API, create a score-based web key for `aggiemarketplace.com` and the site's `hosted.app` address (never `localhost`), register the web app with it under Firebase → App Check, and check that the App Check API is enabled. Set a $5 budget alert for reCAPTCHA. It only warns you; it doesn't stop charges.
  - **Order:** deploy the key with `report`. Wait at least 7 days **and** 20 real sends, and explain every failed check, before using `enforce`. If bots attack sooner, Tony or Satya can approve skipping the rest of that wait. Before `enforce`, also reuse a real token, both one request at a time and several at once. Each token should log `ok` only once, then `reused`. Single-use checking is in beta, and Firebase's docs don't say whether it's safe when requests arrive together. Choose who gets the contact emails and how students can reach an admin first, too. To roll back, set `report` and redeploy **before** changing any reCAPTCHA or App Check settings.
  - **Refused students:** a verified moderator can let one account skip the bot check for 24 hours from `/admin` (at most 10 a day per moderator; the section appears once the key is set). The student still has to open the emailed link, and the email limits still apply. Each bypass is saved in `botCheckBypasses` with who allowed whom and when. Only the server can read or write it.
  - **Email about refused students (temporary; see Current limits):** in `enforce`, the server also emails `BOT_CHECK_CONTACT_EMAIL`, at most once per account and 5 times in total per UTC day. With the 90 verification emails, that's 95 of Resend's 100 a day. Without that setting, students are told to ask the site admin. Keep the address out of the repo: run `firebase apphosting:secrets:set bot-check-contact-email --project aggie-furniture-plus`, enter the address only at the prompt, and say no to editing `apphosting.yaml`. **After** the secret exists, add `BOT_CHECK_CONTACT_EMAIL` to `apphosting.yaml` the same way as `RESEND_API_KEY` (with `secret: bot-check-contact-email`). A missing secret can make the rollout fail.
  - **Never turn on "Enforce" for any product in Firebase's App Check settings.** The main app sends no tokens, so enforcing Firestore or Storage would block those parts of the site.
  - **Testing:** `npm test` covers the route, moderator bypass, contact email and browser token code, using stand-ins for Firebase, reCAPTCHA and Resend (`tests/send-verification.test.ts` and `tests/app-check-token.test.ts`). The emulators skip the check, so they can't show that it works. The `report` trial will be its first test with real tokens. **Not tested yet:** real App Check or reCAPTCHA tokens, the live service account, a real contact email, Safari or Firefox. Going from a refusal to a bypass and then a sent email has only been unit tested.
- After verifying at `/welcome` step 3, an account that finished onboarding goes to the page it came for (`?next=`, internal pages only) or the dashboard. Other accounts continue onboarding. Verifying on `/profile` stays there.
- The link opens Firebase's own page on `aggie-furniture-plus.firebaseapp.com`. Students then return to the site themselves. To send them back automatically, add the site's domain under Authentication → Settings → Authorized domains **before** passing a continue URL in the route. Otherwise no links can be created.
- Enforcement matches everywhere: the client (`isStudent(email, verified)` in `src/lib/domain.ts`), `/api/preferences`, `/api/trust/events`, `/api/listing-suggestions` and `/api/admin/bot-check-bypass` (the `email_verified` claim on a revocation-checked ID token), and `student()` in `firestore.rules` / `storage.rules` (`email_verified == true` plus the lowercased `^[^@]+@ucdavis[.]edu$` match). Subdomains such as `@alumni.ucdavis.edu` and look-alikes such as `@ucdavis.edu.evil.com` are rejected.
- The rules read the ID token, which can say "unverified" for up to an hour after the link is opened. The app refreshes it before treating anyone as a member.
- **Deploy order:** set up Resend (domain, key, hosting config), deploy the app, have every existing account verify (moderators too), and deploy the rules last. Deploying the app before Resend works asks every unverified account to verify with no email coming. Deploying the rules before accounts verify locks them out. **Never run a bare `firebase deploy`**, because it also deploys the rules. Deploy the app with `firebase deploy --only apphosting --project aggie-furniture-plus`, and the rules with the command in step 5 of **Connect the existing Firebase project**.

## Run locally against emulators (`npm run dev:local`)

Prerequisites: **Java 21+** on `PATH` (the Firestore emulator needs it) and the **Firebase CLI** (`npm i -g firebase-tools`).

```powershell
npm run dev:local
```

This starts the Auth, Firestore and Storage emulators for `demo-aggie-furniture-plus`, waits for their ports, then runs `next dev` on http://127.0.0.1:3000 with a demo web config. Every name in `.env.local` is blanked for this process, so the **real** values there are ignored (nothing is read out or printed) — you never touch `aggie-furniture-plus`. Emulator UI: http://127.0.0.1:4000. Ctrl+C stops everything.

To fill the emulator with sample furniture, in a second terminal:

```powershell
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"; $env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"; npm run seed:local
```

`seed:local` writes 24 clearly fictional listings (at least four per category, using `public/images`) owned by two seed accounts (`seed.seller.a@ucdavis.edu`, `seed.seller.b@ucdavis.edu`, password `seed-password-12`, emulator only). It exits with an error unless `FIRESTORE_EMULATOR_HOST` is set and the project id starts with `demo-`, so it can never write to the real project.

Then open http://127.0.0.1:3000/welcome, choose **Create account**, and sign up with any `@ucdavis.edu` address and a 12-character password. Copy the verification link from the dev server's output (`send-verification: emulator link for …`), open it, then choose **I've verified**. `node scripts/verify-emulator-signup.mjs` runs that whole path, including the checks that an unverified account is refused.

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
| `src/components/profile.tsx` | Student authentication, own listings, blocked students and safety guidance |
| `src/lib/domain.ts` | Typed models, search/filter ranking, validation, purchase state transitions |
| `src/lib/purchase-confirmation.ts` | Shared confirmation planner, atomic Firestore updates, preview updates and timestamp restoration |
| `src/lib/firebase.ts` | Lazily initialized Firebase SDK and optional emulator connections |
| `firestore.rules`, `storage.rules` | Deny-by-default authorization and schema/upload constraints |

Firestore collections:

- `listings/{id}`: furniture data and general pickup areas. Verified UC Davis students can read; owners manage listings. No personal emails or exact addresses are stored in listings.
- `users/{uid}/saved`, `/skipped`, `/blocks`: private preferences; readable/writable only by that student.
- `conversations/{listingId_buyerId}`: fixed buyer/seller membership and purchase status. Participant-constrained queries use `array-contains`.
- Inbox fields on each conversation: `lastMessageId/Text/At`, `lastSenderId` (written in the same batch as a new message; the rules check they copy that message exactly) and `buyerReadAt`/`sellerReadAt` (each participant can only move their own). These power the last-message preview, newest-first sorting and the unread badge on Inbox.
- `conversations/{id}/messages`: immutable, sender-attributed messages; only participants can read. Blocking in either direction prevents sending and new request transitions.
- `reports/{listingId_uid}`: one report per student per listing, never on your own listing. Written in the same batch that adds 1 to the listing's `reportCount`; the third open report must set `hidden: true`. Students cannot read reports; admins can read them and close them as `dismissed` or `actioned`.
- `emailVerifications/{hash}` and `emailVerifications/site`: verification email cooldowns and daily counts (the ID is a hash of the address). Server only; clients can't read or write them.
- `admins/{uid}`: marks a moderator. Create it by hand in the Firebase console (any field, e.g. `createdAt`); nobody can write it from the app.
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
- **Help a student the bot check refused** (only once the bot check's key is set): let that account skip it for 24 hours. See **Accounts → Bot check**.
- **Hide all from seller**: hide every other listing from that seller. To stop someone from signing in, disable their account in Firebase console → Authentication (the page shows their user ID).

To make someone an admin: they sign up and verify their email, then in Firebase console → Firestore create a document `admins/<their uid>` (the uid is in Authentication → Users). In the local preview, everyone can open `/admin` and reports stay in the browser.

Other safety rule: chat messages asking to ship, mail or deliver an item are rejected both in the app and by `firestore.rules`.

## User trust scoring

The trust agent is written in Python (`ml/trust/`, standard library only). It flags students who may be scamming or behaving badly, so a moderator can look at them under **People to review** on `/admin`. It never blocks, hides or restricts anyone by itself.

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
- Deploy needed (owner): the new rules are deployed together with the Storage rules, as the last step of the deploy order under **Accounts**. Don't use `--only firestore`: it also turns on the email verification check, which locks out accounts that haven't verified. Deploy the `messages.createdAt` index the chat monitor queries with `firebase deploy --only firestore:indexes --project aggie-furniture-plus`.

## AI listing suggestions

Sellers can ask Claude to suggest a title, category, description and condition from their photos. **Everything is off by default.** Preview mode never uses it. Without it, sellers fill in the form themselves.

**What sellers see:** a short title, a category and a description of up to 5 short bullets, which they can use or copy. With condition estimates on, they also see a suggested condition and any reasons for it. They can change or ignore every suggestion. Claude never suggests a price, size or pickup area.

**These changes apply even when AI is off:**
- Sellers must choose a condition for each new listing. None is preselected.
- Listing pages tell buyers to inspect the item before they pay.
- Sellers can't change the condition once an item is reserved or sold. The form blocks this, and the new Firestore rules also enforce it once they're deployed.

**Status (2026-12-01)**
- **Built:** the full feature is in [PR #11](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/11) and is also combined with other work in draft [PR #12](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/12). It hasn't been merged or deployed, and AI is off.
- **Tested:** automated tests use fake Claude replies (see **Verification**). Six real calls also worked in a local copy, but that's too few to show accuracy.
- **Before merging:** it still needs a review, and the team needs to agree on the three changes above.
- **Before turning on suggestions or condition estimates:** each part must pass the photo test. That hasn't been run. It needs items, the owners' written permission, people to rate the items and approval for paid calls. We also haven't checked whether the live site can use the saved key or how long Claude keeps API data.
- **Before turning on condition estimates:** [PR #10](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/10) must be live, so trust scoring handles AI estimates correctly. The new rules must be live too.
- **Not tested:** real calls for items with obvious wear, calls with several photos or a fallback model, signed-in use on the live site, Safari, and real screen readers.
- **Not included:** price suggestions.

| Feature | How to turn it on |
|---|---|
| Title, category and description | After the suggestions pass the photo test, set `ANTHROPIC_API_KEY` and `AI_LISTING_DETAILS=on` on the server |
| Condition estimates and the photo check | Set `ANTHROPIC_API_KEY`. After `CLAUDE_MODEL` passes the photo test, add it to `CONDITION_TESTED_MODELS` in `src/lib/listing-suggestions-server.ts`. Read **Saved estimates** and the three limits after it first. |

- **Keep the key on the server.** Never put it in a `NEXT_PUBLIC_` variable or commit it. `npm run dev:local` clears every setting named in `.env.local`, even if it's also set in the terminal. To use a local value, remove that name from `.env.local`, then set it in the terminal.
- **Daily limits (UTC):** 10 calls per student and 100 for the whole site. Failed calls count. Only the counts are saved, in `aiUsage`. The server only accepts JPEGs up to 1 MB and 1,200 pixels on each side. If many students make calls at the same moment, some may be told that suggestions aren't available. They can still fill in the form, and the limits still hold. About 10 accounts could use up the whole site's limit for the day.
- **Privacy:** small JPEG copies without location data are sent only when the seller taps **Suggest details** (or **Get AI estimate**), or when they publish or save new photos with the photo check on. Sellers can tick **Skip photo check** before publishing. If they tap Skip during the check, change photos or leave, any photos that haven't been sent won't be. Photos that were already sent can't be recalled, the call may still be charged, and its rating may still be saved. The app doesn't save or log the copies. From Claude's replies, it only saves ratings of Like new, Good or Fair (see below). Before turning this on, check how long API data is kept for the team's Claude account.
- **The new rules must be live before condition estimates are turned on.** They allow `conditionSource` and lock the condition once an item is reserved or sold. While condition estimates are off and no listing has the field, the app works with the old or new rules. If the new rules go live first, changing a locked condition in the old app shows a permission error. A rules deploy also turns on the email verification check, so deploying too early locks out everyone who hasn't verified. Deploy both rulesets together, as the last step of the deploy order under **Accounts**. Keep the field in the rules while any listing uses it. Otherwise, updates to those listings will fail.
- **Saved estimates:** the rules can't prove that Claude chose a rating, so someone could bypass the form and mark their own rating as an AI estimate. To catch this, the server saves each Like new, Good or Fair rating in `aiEstimates` before the seller sees it. Each record has the listing's ID, the seller's ID, the rating and the time. Nobody can read or change these records in the app, and they aren't deleted automatically. **Don't skip trust points for an AI estimate unless it has a matching record from before the buyer started the chat.** Otherwise, a seller could get one after a complaint. Never use these records to question a rating the seller chose.
- **Meeting before the chat:** if a seller meets a buyer before their chat starts, they could get an AI rating in between. These records can't detect that.
- **Misleading photos:** these can still work. A record shows that Claude gave the rating, not that the photos show the real item. A seller could use photos of a nicer item, or keep trying until they get a better rating.
- **Changed ratings:** a record doesn't show which rating the buyer saw. While an item is available (including after a cancelled meetup, or if a request is never accepted), a seller could switch to an older AI rating to avoid points. Changing the rating then can also cost an honest seller this protection. Saving the rating when each chat starts and again when the request is accepted would help, but scoring would still need a rule for changes in between. It also wouldn't show what the buyer saw if they met before the request was accepted, or if it never was.

**Hosting:** the key is already saved in Secret Manager as `anthropic-api-key`, so don't create another secret. First, make sure the live site's backend can use it: `firebase apphosting:secrets:grantaccess anthropic-api-key --backend aggie-marketplace --location us-central1 --project aggie-furniture-plus`. Then add these settings under `env:` in `apphosting.yaml` and deploy only the app, as described under **Accounts**. Never put the key itself in that file. To turn AI off, remove both settings and deploy only the app again.

```yaml
  - variable: ANTHROPIC_API_KEY
    secret: anthropic-api-key
    availability:
      - RUNTIME
  # Only add this after the suggestions pass the photo test.
  - variable: AI_LISTING_DETAILS
    value: "on"
    availability:
      - RUNTIME
```

### Photo test

`scripts/test-condition-ratings.mjs` compares Claude's ratings with ratings that two people agreed on in person. The final test needs exactly 40 items, with at least 8 of each rating and 6 in each category, so always giving the same answer can't pass. Use different items to adjust the prompt. Keep the items, photos and results outside any git folder, and get the owners' written permission first. The file format is at the top of the script.

```powershell
# Only checks the items and shows the estimated cost. Nothing is sent.
node scripts/test-condition-ratings.mjs C:\path\to\items.json
# Makes paid calls. Needs ANTHROPIC_API_KEY in this terminal.
node scripts/test-condition-ratings.mjs C:\path\to\items.json --run --out C:\path\to\results.json
```

To pass the condition test, at least 32 of the 40 ratings must match, with no more than 2 too high. To pass the suggestions test, at least 38 categories must be correct. A person must also check every title and description for made-up details. If the model, effort, rating guide, prompt or photo settings change, clear `CONDITION_TESTED_MODELS`, turn off detail suggestions, and test again with new items.

## Verification

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Browser tests use installed Google Chrome. The 18 scenarios cover 375/768/1280px layouts, overflow, image loading, search/filter reset, saved-item persistence, Discover keyboard/focus behavior, mouse dragging, phone touch swiping, listing create/edit/archive, messaging, requests, reporting, blocking, both roles' purchase confirmations, free exchanges, failed-meetup cancellation, and confirmation persistence. Sample images are bundled locally and rendered through Next.js image optimization. Purchase screenshots use isolated preview fixtures for the other student's activity.

For reliable Windows test shutdown, run the dev server in one terminal and the tests in another:

```powershell
$env:PLAYWRIGHT_BASE_URL = 'http://127.0.0.1:3000'
npm.cmd run test:e2e
```

Security tests require Java 21+ and Firebase CLI:

```powershell
$env:FIREBASE_EMULATORS_PATH = Join-Path (Get-Location) '.local\emulators'
firebase.cmd emulators:exec --project demo-aggie-furniture-plus --only firestore,storage "npm.cmd run test:rules"
```

The `demo-` project is isolated from production. The 37 emulator-backed security tests cover anonymous, unverified and non-UC Davis denial, ownership forgery, private saves, conversation isolation, sender spoofing, blocking, atomic request transitions, both confirmation orders, simultaneous confirmations, forged confirmation/timestamp denial, failed-meetup resolution and cancellation, write-only reports, and Storage ownership/type/size restrictions. Live Firebase behavior and deployed rules still require separate verification.

The AI form tests also need the emulators, because preview mode never uses AI. They use fake Claude replies and block every non-local request. Start `npm run dev:local` in one terminal, then run this in another:

```powershell
$env:E2E_EMULATORS = '1'; $env:PLAYWRIGHT_BASE_URL = 'http://127.0.0.1:3000'
npx.cmd playwright test listing-suggestions.spec.ts --trace off
```

To manually use the emulator-backed UI, run `npm run dev:local` (see "Run locally against emulators" above). No real university email is sent.

## Current limits and remaining verification

- **To change later: the contact for students the bot check refuses is a placeholder.** It will be one team member, who hasn't been chosen yet (`BOT_CHECK_CONTACT_EMAIL`, see Accounts → Bot check). Messages on the site say "ask the site admin" without saying how. Replace it with a real support contact, such as a shared inbox, and show students how to reach it.
- Live Firebase project access, deployed rules, connected uploads, and multi-user workflows require real project configuration and authenticated QA. They have not been verified.
- Browsing loads the newest 200 listings and performs keyword search/filtering locally. This is an initial bounded implementation, not full-marketplace text search. Pagination and a dedicated search index should be added as inventory grows.
- Discover prioritizes saved categories and lower prices; skips are excluded. This is explicit preference ranking, not a trained recommendation model.
- Messaging is realtime when connected, with unread badges, last-message previews, date dividers, sender names, quick replies and Enter to send (Shift+Enter for a new line). Preview conversations have no automated seller replies. There are no push or email notifications, and the other student can't see whether you've read a message.
- Accepted requests support mutual failed-meetup resolution and cancellation before either confirms. There is no automated dispute resolution or forced reservation release; unresolved exchanges need student agreement or trusted administrative review.
- Product photo URLs obtained from Firebase Storage include download tokens. Do not upload confidential images or put private information in furniture photos; tokens can be shared by recipients. Private identity information remains outside listing documents.
- Replacing listing photos does not remove old successful uploads; a retention/cleanup process is still needed. Failed partial uploads are cleaned up where possible.
- No cloud resources were provisioned, rules deployed, site published, or existing user configuration replaced.

## Imagery

The hero and eight sample furniture images were generated using the built-in imagegen tool and saved under `public/images/`. They illustrate fictional fixtures and are never seeded into Firebase. The complete file list and prompt set are in `public/images/README.md`. If an image fails, a local accessible fallback is shown. Real listings require students to upload their own accurate photos.
