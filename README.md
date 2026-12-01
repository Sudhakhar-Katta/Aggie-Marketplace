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
5. Review the security rules before deploying them. `firestore.rules` and `storage.rules` must be deployed to protect the live data model. Both are live on `aggie-furniture-plus`. Deploy them **together** with `firebase deploy --only firestore:rules,storage --project aggie-furniture-plus`, because both check that the email is verified. Deploy index changes separately with `--only firestore:indexes`. Read the deploy order under **Accounts** first. **Do not use the live data model under permissive rules.**
6. Restart the Next.js server after changing environment values; public configuration is embedded at build time.

All five Firebase environment fields are required to enter connected mode. With configuration present, signed-out users (and non-UC Davis accounts) see the student sign-in gate, and unverified students are asked to verify their email. Live mode never seeds or mixes in sample data. `.firebaserc` sets the default project to `aggie-furniture-plus`; no global account selection was changed.

If the project has no Storage bucket, creating a listing with photos shows "Photo uploads aren't set up yet. Ask the site admin to enable Firebase Storage." instead of a raw Firebase error. Upload rules and limits are unchanged.

## Accounts

- **Members verify their email.** Anyone with an exact `something@ucdavis.edu` address (any case) and a 12+ character password can create an account, but they can't read or write any marketplace data until they open the link emailed to that address.
- Unverified accounts see "check your inbox" at `/welcome` step 3 and on `/profile`. That panel (`src/components/check-inbox.tsx`) sends the first email itself, once per browser tab. It has a resend button (60-second cooldown) and an "I've verified" check.
- `POST /api/auth/send-verification` checks the ID token, creates the link with the Admin SDK and sends it through **Resend**. The server needs `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. Emails come from `aggiemarketplace.com`, so that exact domain must be verified in Resend. `Aggie Marketplace <verify@aggiemarketplace.com>` is a suggested value; the mailbox name isn't decided, and the code has no default. The domain's DMARC policy is strict (`p=reject; adkim=s; aspf=s`), so the address can't use a subdomain unless Resend signs for that same subdomain. Never prefix either with `NEXT_PUBLIC_`, and never commit the key. Without them, the route returns 503 and the student is told emails aren't set up yet and their account is saved. If Resend rejects the key or the domain (401 or 403), students get that same message. Only a successful send is reported as sent. A failed send keeps the 60-second cooldown but doesn't use up the daily limits. With the Auth emulator, the link is logged by the dev server and nothing is emailed.
- **Send limits:** each inbox gets at most 5 emails and the whole site at most 90 per UTC day, plus the 60-second cooldown. The 90 stays under Resend's free plan (100 a day, 3,000 a month); change `SITE_DAILY_LIMIT` in the route if the plan changes. Inboxes are counted by address, ignoring any `+tag`, so recreating an account doesn't reset the limit. Someone creating lots of accounts could still use up the day's 90 and block new verifications until midnight UTC. Stopping that needs bot protection on sign-up.
- After verifying at `/welcome` step 3, an account that finished onboarding goes to the page it came for (`?next=`, internal pages only) or the dashboard. Other accounts continue onboarding. Verifying on `/profile` stays there.
- The link opens Firebase's own page on `aggie-furniture-plus.firebaseapp.com`. Students then return to the site themselves. To send them back automatically, add the site's domain under Authentication → Settings → Authorized domains **before** passing a continue URL in the route. Otherwise no links can be created.
- Enforcement matches everywhere: the client (`isStudent(email, verified)` in `src/lib/domain.ts`), `/api/preferences` (the `email_verified` claim on a revocation-checked ID token), and `student()` in `firestore.rules` / `storage.rules` (`email_verified == true` plus the lowercased `^[^@]+@ucdavis[.]edu$` match). Subdomains such as `@alumni.ucdavis.edu` and look-alikes such as `@ucdavis.edu.evil.com` are rejected.
- The rules read the ID token, which can say "unverified" for up to an hour after the link is opened. The app refreshes it before treating anyone as a member.
- **Deploy order:** set up Resend (domain, key, hosting config), deploy the app, have every existing account verify (moderators too), and deploy the rules last. Deploying the app before Resend works asks every unverified account to verify with no email coming. Deploying the rules before accounts verify locks them out.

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
- **Hide all from seller**: hide every other listing from that seller. To stop someone from signing in, disable their account in Firebase console → Authentication (the page shows their user ID).

To make someone an admin: they sign up and verify their email, then in Firebase console → Firestore create a document `admins/<their uid>` (the uid is in Authentication → Users). In the local preview, everyone can open `/admin` and reports stay in the browser.

Other safety rule: chat messages asking to ship, mail or deliver an item are rejected both in the app and by `firestore.rules`.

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

The `demo-` project is isolated from production. The 26 emulator-backed security tests cover anonymous, unverified and non-UC Davis denial, ownership forgery, private saves, conversation isolation, sender spoofing, blocking, atomic request transitions, both confirmation orders, simultaneous confirmations, forged confirmation/timestamp denial, failed-meetup resolution and cancellation, write-only reports, and Storage ownership/type/size restrictions. Live Firebase behavior and deployed rules still require separate verification.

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
