# Sophia mockup implementation

Branch: `feature/mockup-ui-redesign`. No merge or deployment is authorized.

## Repository audit

Next.js App Router and React with TypeScript; Tailwind v4 is imported in
`src/app/globals.css`, with most layout implemented in shared CSS classes.
`src/app` contains Browse (`/`), Discover, Saved, Sell, Profile, Inbox, listing
details and `/api/preferences`. `src/components/ui.tsx` supplies Shell,
navigation, SVG icons, listing cards, photos, loading and empty states.
`marketplace-provider.tsx` owns listing and user state shared across routes.

Firebase web services are initialized lazily in `src/lib/firebase.ts` using
the existing public environment variables. Auth requires a verified UC Davis
email. Firestore subscriptions restore listings, saved/skipped IDs, blocks and
conversations. Listing uploads use Firebase Storage. No changes were made to
authentication, messaging, purchases, uploads or Firestore security rules.
Existing local preview fixtures remain explicitly labeled and browser-persisted.
No new example listings or images were introduced.

The initial branch was `preview/human-centered-ui`, with extensive uncommitted
changes. Those changes were preserved when creating the feature branch.

## References

The requested `docs/mockups/` path did not exist. The user explicitly approved
using `design/mockup_folder/color.png`, `compare.png`, `swip.jpg`, `filters.png`
and `product_detail.jpg`. All five were visually inspected before implementation.
The compare reference has a left filter rail, equal side-by-side cards, title,
upper-right toggle and centered Neither action. Swipe adds a right shortlist and
circular X/heart actions beside a single card. Product cards use a wide photo,
green condition badge, save heart, title and navy price on one row, then category,
pickup area, dimensions and description. Filters use compact outline controls and
a compass arrangement for pickup locations.

The blue primary swatch appears navy in the image although its printed label is
`#0066FF`. Written tokens take precedence; navy remains a separate price/icon
token. Cards visibly have tighter corners in the page images than the 20px token;
the written 20px radius takes precedence. See root `design.md` for current tokens.

## Implementation and model boundaries

`furniture-card.tsx` exports FurnitureCard and its typed props.
`discovery-components.tsx` provides FilterSidebar and ShortlistPanel and re-exports
the card for compatibility with existing imports.
Compare and Swipe share the same filter state. Compare remains mounted across
mode changes so switching modes does not issue another pair. Filter changes
remount comparison to clear stale issued pairs. Minimum price and multiple
conditions extend the existing constraints object backward-compatibly; the
server validates and applies them when issuing and submitting comparisons.
There is no listing or model schema migration.

The TypeScript online logistic model remains in `src/lib/preferences.ts`.
It encodes price, category and condition into the existing 13 features. The
unchanged ComparisonService issues same-category pairs and transactionally
validates eligibility, blocks, consumption and idempotency. Events remain scoped
to the authenticated user's `userPreferences/{uid}` and retain A/B IDs and choice.
Retries reuse the pending event key. Skip uses the already supported `skip`
choice; `learn` preserves weights and counters. Save is a separate action.
Recommendations below Compare retain the current learned ranking.

Swipe retains saved-category ranking, explicit sorting and the existing
`users/{uid}/saved` and `users/{uid}/skipped` pathways. Those pathways do not train
the pairwise model. No synthetic alternative or new training signal is created.
Undo, seller gallery and listing detail access remain available. Server failures
show an error with retry controls instead of reporting a successful save.

## Data limitations

- Existing categories combine sofas and chairs as Seating. The sidebar exposes
  that actual category and explains why those cannot be independently filtered.
- Lamps map to Lighting; Tables & Desks map to Desks & tables. Labels do not
  change stored categories or feature ordering.
- East Davis is unavailable in the existing allowed listing areas and is disabled
  with an explanation. No location is inferred from titles or images.
- Compare still requires two available listings of the same category and retains
  the existing 200-listing server inventory limit.

## Responsive behavior

At desktop widths, Compare has a 200px filter rail and equal cards; Swipe adds a
224px shortlist. At tablet widths filters move to a drawer. Mobile stacks compare
cards and puts swipe actions under the product with shortlist access below.
The drawer supports Escape, focus containment and focus restoration. All controls
have at least 44px targets; motion is restrained and honors reduced motion.

## Local execution

Run `npm.cmd ci`, then `npm.cmd run dev` and open
`http://127.0.0.1:3000/discover`. Configure `.env.local` from `.env.example` only
when using the existing Firebase project. Without Firebase configuration the
existing browser preview remains available. Use local emulators for integration
tests; never point automated fixture tests at production.

## Validation and delivery

- `npm.cmd test`: 12 passed, including new minimum-price and condition coverage.
- `npm.cmd run build`: passed with all existing routes; no lint script exists.
- `npm.cmd run typecheck`: passed.
- Firebase emulator preference integration: 5 passed, none skipped. This includes
  authenticated HTTP requests to the actual Next.js route, isolation of two
  students, retry deduplication, concurrent updates, skip invariance, invalid-pair
  rejection, minimum price and condition eligibility.
- Firestore/Storage emulator security rules: 10 passed, including authentication,
  private saved/preference data, messaging, blocking, purchases and photo uploads.
- The full working-tree browser run initially passed 43/50. All seven failures
  were fixed and passed focused reruns. Nine of those tests belong to the user's
  pre-existing untracked human-centered suite, which remains outside this commit.
- To verify delivery isolation, the staged files were copied to an ignored review
  directory. All 41 browser tests in that snapshot passed in one full run. The
  snapshot shares the installed dependencies; only its temporary Turbopack root
  was adjusted to permit that. No repository configuration was changed.
- Final screenshots cover Compare and Swipe at 1440px, 1024px and 390px. Images
  were allowed to load before full-page capture. Reviewed equal card widths,
  alignment, photo proportions, typography, control placement, filter/shortlist
  placement and mobile overflow. The short-desktop layout retains access to the
  Neither action. Final category icons and navy catalog prices were followed by
  another responsive screenshot pass.

Screenshots are retained locally under `.local/mockup-ui/` as
`mockup-compare-{1440,1024,390}.png` and `mockup-swipe-{1440,1024,390}.png`.
They are QA artifacts and are not application assets.

Production Firebase credentials and real student sessions were not used. Emulator
success does not establish production project access. The locked dependency
install reported five high-severity dependency advisories; dependencies were not
upgraded as part of this visual redesign.

## Files in the implementation commit

- `design.md`: current reusable design specification above the preserved historical brief.
- `src/app/globals.css`: shared tokens and scoped responsive discovery styles.
- `src/components/discovery-components.tsx`: shared card, filters and shortlist.
- `src/components/discover.tsx`: mode composition, swipe actions and existing undo/gallery controls.
- `src/components/preference-discovery.tsx`: shared cards and externally supplied filters, existing learning flow.
- `src/lib/preferences.ts`: backward-compatible shopping-constraint validation and eligibility only.
- `tests/preferences.test.ts`, `tests/preferences.integration.test.ts`: filter regression tests.
- `tests/e2e/mockup-ui.spec.ts`: redesign interactions, error recovery and responsive captures.
- `tests/e2e/discover-photos.spec.ts`, `discover-workspace.spec.ts`,
  `marketplace.spec.ts`, `preferences.spec.ts`, `redesign.spec.ts`: existing tests
  updated for the new controls while preserving their functional checks.
- Five approved reference images in `design/mockup_folder/` and this report.

Unrelated pre-existing CSS and homepage-copy test edits were excluded from the
staged commit using selective patches. Other pre-existing page edits, old-image
deletions and untracked design/review files remain in the working tree. They were
not discarded or swept into the redesign commit. No merge, PR or deployment was performed.

## Phase 4 reusable card follow-up

Extracted `FurnitureCard` to its own module with documented props, wrapper-independent
styles, configurable eager loading and an explicit seller-gallery option. Both Swipe
and Compare import it directly. Local photo/save/error state resets when the listing
ID changes, and all card buttons are safe to use inside forms. Save, photo navigation
and comparison remain separate actions using the existing marketplace provider.
The shared `FurniturePhoto` helper now accepts missing or blank sources and uses the
existing placeholder, covering legacy listings in recommendations as well as cards.

Validation: production build and TypeScript passed; 18 focused browser tests passed.
Two new regressions cover empty photo lists with retained listing facts and saved
state, and card styling without the Discover wrapper. Existing photo-gallery,
comparison, save/reject, filter and responsive checks remain green. The screenshot
helper now tolerates a save notification that has already expired.

## Mobile image carousel follow-up

Multi-photo cards now support touch-left for next and touch-right for previous in
both Compare and Swipe. Pointer capture and horizontal-intent detection keep photo
navigation separate from vertical scrolling. The swipe deck now starts drags
explicitly, allowing the photo carousel to own its touch events without accidentally
saving or rejecting a listing. Card-body touch swipes, single-photo phone swipes,
desktop dragging, buttons and thumbnails retain their existing behavior.

Validation: 20 focused browser tests passed, including actual emulated touch input,
vertical page scrolling, card-body rejection, and unchanged saved/skipped/preference
state during photo navigation. A separate four-test gesture run also passed for
Compare/Swipe photo swipes, desktop mouse dragging and single-photo phone swipes.
Production build and TypeScript passed.

## Carousel photo transitions

Multi-photo images fade in over 160ms after the next image loads. Cached images are
recognized after hydration so they cannot remain hidden. Each requested photo has
its own keyed load state; rapid navigation cannot reveal an outdated image. The
image frame remains fixed, and reduced-motion users see the loaded image without
animation. Single-photo cards retain their existing rendering.

Validation: 13 targeted browser tests, production build and TypeScript passed.
Coverage includes unchanged frame dimensions, fade duration, reduced-motion behavior,
mobile photo gestures, gallery controls, missing photos and separate preference actions.

## Phase 5 Compare layout refinement

Re-reviewed the approved Compare image against the running application. The
comparison cards now start on the same horizontal line as the filter sidebar.
Status feedback sits below the centered Neither action, keeping the primary photo
comparison uninterrupted. The desktop filter sidebar has a bounded, independently
scrollable height; all existing lower controls remain keyboard-accessible. Desktop
header spacing follows the reference while shorter desktops retain visible actions.
Tablet and mobile retain the existing filter drawer and responsive cards.

No Firebase, preference-model, pair-selection or event-submission logic changed.
The existing shared cards, explicit choice buttons, recommendation results and saved
state remain available. The error-recovery hint now points to the actual control below.

Validation: 30 browser tests, production build and TypeScript passed. Added checks
cover equal card widths/heights, sidebar/card alignment, top-right toggle placement,
centered Neither placement, short-desktop visibility and independent sidebar scrolling.
Existing tests verified preference persistence, skip invariance, duplicate prevention,
photo interactions, error recovery, filters and responsive layouts. Updated captures
are under `.local/mockup-ui/compare-phase5-{1440,1024,390}.png`.

## Persistent desktop Compare filters

The desktop Compare sidebar now stays 16px from the viewport top as the page
scrolls. Its existing bounded height and internal scrolling keep every filter
reachable. Tablet/mobile drawers and filter persistence across modes are unchanged.
Six targeted browser checks passed for sticky positioning, lower-filter access,
responsive layouts, shared filters and the mobile drawer.
