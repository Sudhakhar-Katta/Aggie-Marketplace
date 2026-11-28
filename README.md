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
3. Copy `.env.example` to `.env.local`. Add the **existing web app's public configuration** from Firebase project settings. Do not invent API keys, storage bucket names, or app IDs. The verification email route also needs a service-account key; see "Verification emails (Resend)" below.
4. Inspect Email/Password Authentication and authorized development domains. Existing settings have not been changed. Accounts must confirm their `@ucdavis.edu` email before marketplace access. The profile screen supports sign-up, sign-in, verification resend/refresh, reset password, and sign-out.
5. Review and run the local security tests before requesting approval to deploy rules. `firestore.rules` and `storage.rules` must be deployed to protect the live data model. Firestore rules and indexes are deployed to `aggie-furniture-plus` (us-west2); redeploy with `firebase deploy --only firestore` whenever they change. Storage rules are not deployed because the project has no Storage bucket yet. **Do not use the live data model under permissive rules.**
6. Restart the Next.js server after changing environment values; public configuration is embedded at build time.

All five Firebase environment fields are required to enter connected mode. With configuration present, unsigned/unverified users see the student sign-in gate. Live mode never seeds or mixes in sample data. `.firebaserc` sets the default project to `aggie-furniture-plus`; no global account selection was changed.

## Verification emails (Resend)

Sign-up and "Resend email" call `POST /api/auth/send-verification`, which emails a Firebase verification link through Resend. It only emails `@ucdavis.edu` accounts that are not yet verified, with a 60 s cooldown per account. Set these server-only values in `.env.local` and in the host's environment settings:

- `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY` (service-account key used by the server routes; if unset, Application Default Credentials are used instead)
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (the sending domain must be verified in Resend)

To use the route with emulators, set `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` and `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` in the server environment (as well as `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true` for the browser); the link is then logged to the server console instead of emailed. The route needs a Node.js server host: on the Spark plan Firebase can't run it, so use Vercel or similar.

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
| `src/components/profile.tsx` | Student authentication, verification, own listings, blocked students and safety guidance |
| `src/lib/domain.ts` | Typed models, search/filter ranking, validation, purchase state transitions |
| `src/lib/purchase-confirmation.ts` | Shared confirmation planner, atomic Firestore updates, preview updates and timestamp restoration |
| `src/lib/firebase.ts` | Lazily initialized Firebase SDK and optional emulator connections |
| `firestore.rules`, `storage.rules` | Deny-by-default authorization and schema/upload constraints |

Firestore collections:

- `listings/{id}`: furniture data and general pickup areas. Verified students can read; owners manage listings. No personal emails or exact addresses are stored in listings.
- `users/{uid}/saved`, `/skipped`, `/blocks`: private preferences; readable/writable only by that student.
- `conversations/{listingId_buyerId}`: fixed buyer/seller membership and purchase status. Participant-constrained queries use `array-contains`.
- Inbox fields on each conversation: `lastMessageId/Text/At`, `lastSenderId` (written in the same batch as a new message; the rules check they copy that message exactly) and `buyerReadAt`/`sellerReadAt` (each participant can only move their own). These power the last-message preview, newest-first sorting and the unread badge on Inbox.
- `conversations/{id}/messages`: immutable, sender-attributed messages; only participants can read. Blocking in either direction prevents sending and new request transitions.
- `reports/{listingId_uid}`: one report per student per listing, never on your own listing. Written in the same batch that adds 1 to the listing's `reportCount`; the third open report must set `hidden: true`. Students cannot read reports; admins can read them and close them as `dismissed` or `actioned`.
- `admins/{uid}`: marks a moderator. Create it by hand in the Firebase console (any field, e.g. `createdAt`); nobody can write it from the app.
- `listings.hidden` / `listings.reportCount`: hidden listings are readable only by their owner and admins, so browse queries filter `hidden == false` (composite index in `firestore.indexes.json`).
- Storage `listings/{ownerId}/{listingId}/{imageId}`: verified-student reads, owner-only uploads/deletes; JPG, PNG and WebP content types up to 5 MB. Up to four images per listing are accepted by the UI.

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

The `demo-` project is isolated from production. The 17 emulator-backed security tests cover unverified/nonstudent denial, ownership forgery, private saves, conversation isolation, sender spoofing, blocking, atomic request transitions, both confirmation orders, simultaneous confirmations, forged confirmation/timestamp denial, failed-meetup resolution and cancellation, write-only reports, and Storage ownership/type/size restrictions. Live Firebase behavior and deployed rules still require separate verification.

To manually use the emulator-backed UI, set all environment fields to a local demo web configuration with project ID `demo-aggie-furniture-plus`, and `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true`, then start the auth, Firestore and Storage emulators. Verification emails are available through the Authentication emulator; no real university email is sent.

## Current limits and remaining verification

- Live Firebase project access, deployed rules, account verification emails, connected uploads, and multi-user workflows require real project configuration and authenticated QA. They have not been verified.
- Browsing loads the newest 200 listings and performs keyword search/filtering locally. This is an initial bounded implementation, not full-marketplace text search. Pagination and a dedicated search index should be added as inventory grows.
- Discover prioritizes saved categories and lower prices; skips are excluded. This is explicit preference ranking, not a trained recommendation model.
- Messaging is realtime when connected, with unread badges, last-message previews, date dividers, sender names, quick replies and Enter to send (Shift+Enter for a new line). Preview conversations have no automated seller replies. There are no push or email notifications, and the other student can't see whether you've read a message.
- Accepted requests support mutual failed-meetup resolution and cancellation before either confirms. There is no automated dispute resolution or forced reservation release; unresolved exchanges need student agreement or trusted administrative review.
- Product photo URLs obtained from Firebase Storage include download tokens. Do not upload confidential images or put private information in furniture photos; tokens can be shared by recipients. Private identity information remains outside listing documents.
- Replacing listing photos does not remove old successful uploads; a retention/cleanup process is still needed. Failed partial uploads are cleaned up where possible.
- No cloud resources were provisioned, rules deployed, site published, or existing user configuration replaced.

## Imagery

The hero and eight sample furniture images were generated using the built-in imagegen tool and saved under `public/images/`. They illustrate fictional fixtures and are never seeded into Firebase. The complete file list and prompt set are in `public/images/README.md`. If an image fails, a local accessible fallback is shown. Real listings require students to upload their own accurate photos.
