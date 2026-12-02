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
3. Create `.env.local` with the **existing web app's public configuration** from Firebase project settings (the five `NEXT_PUBLIC_FIREBASE_*` values) and the server service account (`FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`, used by `/api/preferences`). Do not invent API keys, storage bucket names, or app IDs, and never commit or paste these values anywhere. `npm run check:env` reports which names are missing (names only).
4. Email/Password Authentication must be enabled. See **Accounts** below for what a sign-up requires.
5. Review the security rules before deploying them. `firestore.rules` and `storage.rules` must be deployed to protect the live data model. Firestore rules and indexes are deployed to `aggie-furniture-plus` (us-west2); redeploy with `firebase deploy --only firestore --project aggie-furniture-plus` whenever they change. Storage rules are not deployed because the project has no Storage bucket yet — add `,storage` only once a bucket exists. **Do not use the live data model under permissive rules.**
6. Restart the Next.js server after changing environment values; public configuration is embedded at build time.

All five Firebase environment fields are required to enter connected mode. With configuration present, signed-out users (and non-UC Davis accounts) see the student sign-in gate. Live mode never seeds or mixes in sample data. `.firebaserc` sets the default project to `aggie-furniture-plus`; no global account selection was changed.

If the project has no Storage bucket, creating a listing with photos shows "Photo uploads aren't set up yet. Ask the site admin to enable Firebase Storage." instead of a raw Firebase error. Upload rules and limits are unchanged.

## Accounts

- **Email verification is off by product decision.** Anyone with a UC Davis-format address (`something@ucdavis.edu`, exact domain, any case) and a 12+ character password can create an account and use the whole site immediately. There is no "check your inbox" step and no verification email.
- That means the app does not prove someone controls the address they signed up with. Password reset still goes to the **real** inbox, so the actual owner of an address can always reclaim the account with "Forgot your password?".
- Enforcement matches everywhere: the client (`isStudent` / `isUcDavisEmail` in `src/lib/domain.ts`), `/api/preferences` (domain check on a revocation-checked ID token), and `student()` in `firestore.rules` / `storage.rules` (`request.auth != null` plus the lowercased `^[^@]+@ucdavis[.]edu$` match). Subdomains such as `@alumni.ucdavis.edu` and look-alikes such as `@ucdavis.edu.evil.com` are rejected.
- Until the updated rules are deployed, the live rules still require `email_verified`, so a new account can sign in but can't read any data.
- `POST /api/auth/send-verification` and the `RESEND_*` settings are kept but unused; `npm run check:env` lists `RESEND_*` as optional.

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

Then open http://127.0.0.1:3000/welcome, choose **Create account**, and sign up with any `@ucdavis.edu` address and a 12-character password; you go straight to "What brings you here?" (step 3 of 5).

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

- `listings/{id}`: furniture data and general pickup areas. Signed-in UC Davis students can read; owners manage listings. No personal emails or exact addresses are stored in listings.
- `users/{uid}/saved`, `/skipped`, `/blocks`: private preferences; readable/writable only by that student.
- `conversations/{listingId_buyerId}`: fixed buyer/seller membership and purchase status. Participant-constrained queries use `array-contains`.
- Inbox fields on each conversation: `lastMessageId/Text/At`, `lastSenderId` (written in the same batch as a new message; the rules check they copy that message exactly) and `buyerReadAt`/`sellerReadAt` (each participant can only move their own). These power the last-message preview, newest-first sorting and the unread badge on Inbox.
- `conversations/{id}/messages`: immutable, sender-attributed messages; only participants can read. Blocking in either direction prevents sending and new request transitions.
- `reports/{listingId_uid}`: one report per student per listing, never on your own listing. Written in the same batch that adds 1 to the listing's `reportCount`; the third open report must set `hidden: true`. Students cannot read reports; admins can read them and close them as `dismissed` or `actioned`.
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
- **Hide all from seller**: hide every other listing from that seller. To stop someone from signing in, disable their account in Firebase console → Authentication (the page shows their user ID).

To make someone an admin: they sign in once, then in Firebase console → Firestore create a document `admins/<their uid>` (the uid is in Authentication → Users). In the local preview, everyone can open `/admin` and reports stay in the browser.

Other safety rule: chat messages asking to ship, mail or deliver an item are rejected both in the app and by `firestore.rules`.

## User trust scoring

The trust agent is written in Python (`ml/trust/`). Scoring, the simulator and evaluation use only the standard library. Claude calls and Firestore also need the packages in `ml/trust/requirements.txt`. The agent flags students who may be scamming or behaving badly, so a moderator can look at them under **People to review** on `/admin`. It never blocks, hides or restricts anyone by itself.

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

**Status (2026-12-01):** the **Failed reads**, **ID limits**, **Message times**, **Fake chat lines**, **Listing titles**, **Long chats**, **Answer limit**, **Long chats in reviews** and **Older chats in reviews** changes below are finished and in draft [PR #14](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/14) (branch `claude/musing-swanson-858720`). It hasn't been merged or deployed. **On 2026-12-01, Tony decided to include it in the email verification rollout**, draft [PR #12](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/12), which doesn't include it yet. Which sign-in change ships is still open, so the `sentAt` deploy order below covers both possibilities. Merging and deploying still need Tony's yes. Nothing else is in progress.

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
  - **Email verification ([PR #12](https://github.com/Sudhakhar-Katta/Aggie-Marketplace/pull/12)):** it deploys the app first and both sets of rules last, after every account has verified. Steps 1 to 3 must happen before it deploys the app.
  - **If a Google-only sign-in switch replaces it:** that switch deploys the app and then both sets of rules a few minutes later. Both happen within its planned outage, which locks out the old password sessions anyway. Skip step 2's temporary rules, deploy the `messages.sentAt` index with its other indexes, and include this branch's rule changes in its new rules.
  - **Either way,** stop and restart the chat monitor as in step 3.
  1. Deploy the indexes with `--only firestore:indexes`, and wait until they're ready.
  2. Make a temporary copy of the rules **that are live now**, not the ones on `main`. Change only the message rule: add `'sentAt'` to its `hasOnly` list, then add `&& request.resource.data.get('sentAt', request.time) == request.time`. Deploy it with `--only firestore:rules`. Both apps can then send messages, and fake times are still rejected.
  3. If the chat monitor is running, stop the old version, then start the new one. It ignores the old saved position and starts from now.
  4. Deploy the app, and give students time to refresh their open tabs. In the email rollout, this is its "Deploy only the app" step. Waiting for every account to verify gives students that time.
  5. Deploy the final rules, with this branch's message rule. In the email rollout, this is its last step, when both sets of rules are deployed together. Until then, messages from old tabs have no `sentAt`, so the new monitor doesn't check them.
- **Tests:** `python -m pytest -c ml/pytest.ini ml/tests -q` uses a fake Claude client, so it makes no paid calls. Four of the tests also need `google-cloud-firestore` and the Firestore emulator, and are skipped without them. To include them, set `FIRESTORE_EMULATOR_HOST` as shown above while `npm run dev:local` runs. Each one uses its own new `demo-trust-test-*` project, so your other emulator data doesn't change. The security tests under **Verification** cover the ID limits and `sentAt`.
- **Known problems (not fixed):**
  - **Reviews can miss the middle of a very long chat:** a student can still hide a message by sending a lot of text both before and after it. Each side needs about 12,000 to 240,000 bytes, depending on how much space the other chats use. Nothing is left out unless the review's chats add up to more than 480,000 bytes. The caveats say how many messages are missing, but not what they say.
  - **Reviews can miss chats if there are more than 20:** a student can still hide a chat without evidence by having at least 10 older and 10 newer ones. The more chats have evidence, the fewer it takes, and if 19 or more do, newer chats alone are enough. The caveats say how many chats are missing, but not which ones.
  - **Some errors still stop the agent**, even with `--watch`. Examples are failing to save a finding, read the queue, find new messages, or read or save the chat monitor's position. If a finding can't be saved, that student and everyone still waiting for a review have already left the queue. They aren't reviewed until a new event puts them back.
  - **`--limit` and `--dry-run` with `--once` or `--watch`** still save scores and remove students from the queue. Students they skip aren't reviewed until a new event puts them back.
  - **Repeat cost:** if a check's flags can't be saved, the next try pays for that check again. If the agent stops before it saves its position at the end of a pass, the next run pays for all of that pass's checks again.
- **Not tested with these changes:** the `messages.sentAt` index and the deploy order on the live project (the app and rules combinations were only tested on the emulator), real Claude calls, Playwright, the production build, and `npm run test:preferences:integration`.
- Privacy: the agent doesn't add names, emails or user IDs to the text it sends to Claude. In reviews, students appear as THEM/OTHER and conversations as letters. In chat checks, students appear as BUYER/SELLER. Some identifying details can still be sent: anything students type in chats, report notes and listings, and the photo links in reviews, which contain the seller's user ID, the listing ID and an access token. Student text is marked as data. Its `<`, `>` and quotation marks are replaced so it can't close the tags or quotes around it. That doesn't guarantee that Claude ignores instructions in it. Because Claude reads student chats, say so in the community guidelines before turning `--chats` or reviews on for real users.
- The model is `claude-opus-5-5` by default (set `TRUST_AGENT_MODEL` to change it).
- Deploy needed (owner): `firebase deploy --only firestore --project aggie-furniture-plus` pushes the new rules and the `messages.createdAt` index the chat monitor queries.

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

The `demo-` project is isolated from production. The 17 emulator-backed security tests cover anonymous/non-UC Davis denial (unverified UC Davis accounts are allowed), ownership forgery, private saves, conversation isolation, sender spoofing, blocking, atomic request transitions, both confirmation orders, simultaneous confirmations, forged confirmation/timestamp denial, failed-meetup resolution and cancellation, write-only reports, and Storage ownership/type/size restrictions. Live Firebase behavior and deployed rules still require separate verification.

To manually use the emulator-backed UI, run `npm run dev:local` (see "Run locally against emulators" above). No real university email is sent.

## Current limits and remaining verification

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
