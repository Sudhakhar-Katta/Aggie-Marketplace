# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

UC Davis students with a verified `@ucdavis.edu` account, buying and selling used furniture from each other. Demand peaks around move-in and move-out. Most arrive on a phone, often between classes or while standing in an emptying apartment.

- **Buyers** need to find a specific piece fast at a student budget, trust the seller enough to meet a stranger, and pick it up nearby.
- **Sellers** need to list an item in under two minutes and hand it off before they leave town.

## Product Purpose

Aggie Furniture Plus is a student-only furniture marketplace. Success means a student finds a piece, messages the seller, meets up safely and confirms the purchase without leaving the app.

Core jobs:

1. **Find:** Browse with filters (category, budget, pickup area, condition) and search.
2. **Learn taste:** Discover, with Swipe and Compare ("Which would you rather have?"). A comparison goal unlocks personalized picks.
3. **Talk:** in-app messaging with the seller.
4. **Meet safely:** suggested public meetup spots and in-person exchange.
5. **Confirm:** a two-sided purchase confirmation, including a failed-meetup path.
6. **Sell:** a short listing form with photo upload.

## Positioning

Only UC Davis students can use it, and it is built around the campus move cycle. Discover learns each student's taste from pairwise comparisons, so picks reflect what they actually chose, not just what they filtered for. Safety (student-only access, public meetup spots, reporting, moderation, trust scoring) is part of the flow, not a bolt-on.

## Operating Context

- Routes: `/` landing (signed-out), `/browse`, `/discover`, `/listings/[id]`, `/sell`, `/inbox`, `/saved`, `/profile`, `/dashboard` (home for members), `/welcome` (5-step onboarding), `/login`, `/admin` ("People to review").
- **Preview mode:** with no Firebase config, the whole app runs on sample listings stored in `localStorage`. Design reviews and e2e tests use it.
- Connected mode runs on Firebase (Auth, Firestore, Storage) and is deployed with Firebase App Hosting from `main`.

## Capabilities and Constraints

- Next.js 16 (Turbopack) + React, Tailwind theme aliases over CSS variables in `src/app/globals.css`. This Next version has breaking API changes; see CLAUDE.md.
- Furniture categories: Seating, Desks & tables, Beds, Storage, Lighting. Conditions: Like new > Good > Fair. Five pickup areas.
- The Discover preference model, data, Firebase rules, auth/routing policy, messaging, purchase confirmation, moderation and trust scoring are fixed for visual work.
- Copy and hooks that e2e tests assert must be kept (for example "<n> comparisons learned.", "Step N of 5").
- No dark mode for now.

## Brand Commitments

- Name: **Aggie Furniture Plus**.
- Feel: a polished campus shopping app. Trustworthy, because strangers meet in person. A bit of energy, never a template. Photo-first, and the interface chrome stays in the background.
- On 2026-11-27 the owner approved visual direction **"Direction C: Modern campus app"**. The visual details live in DESIGN.md.

## Evidence on Hand

- Real listing photos come from sellers (Firebase Storage). Preview mode ships sample listings in `src/lib/sample-data.ts` with app-stored images.
- Reference mockups: `design/mockup_folder/`.
- **Must not be invented:** counts, distances, ratings, reviews, testimonials or user numbers. A count appears only when it is computed from real listings.

## Product Principles

1. **The furniture is the hero.** Photos, price and condition do the talking.
2. **Trust is designed in.** Make safety cues (student-only, meetup spots, reporting) visible at the moment they matter.
3. **Fast on a phone.** Every core job works one-handed on a 375px screen.
4. **Honest by default.** Use real data or nothing, and say plainly what the app can't do yet.
5. **Earn the taste data.** Comparisons should feel quick and rewarding, and progress should always be visible.

## Accessibility & Inclusion

WCAG 2.1 AA: contrast, 44px minimum touch targets, visible focus, full keyboard paths, `prefers-reduced-motion` respected (including smooth scroll), and `aria-live` for status changes.
