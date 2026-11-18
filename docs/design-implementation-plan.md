# Marketplace redesign implementation plan

## Scope and source

Primary source: `design.md`, read in full. No external visual URL or separate Option A
image is supplied there; implement its written head-to-head direction using existing
product photographs, not invented reference assets. Existing Next.js/Tailwind 4,
plain global CSS, Motion and SVG icons suffice; add no UI dependency or remote font.

Branch: `feature/marketplace-ui-redesign`, created from latest commit `96620df`.
The required preference functionality exists as uncommitted work, not a later commit.
All prior edits/untracked learning and Python files are preserved. Do not claim this
branch contains those features as commits. Do not push, merge or deploy.

Conflicts: this task explicitly supersedes learning_module.md's old branch restriction.
design.md supersedes AGGIE_DESIGN.md's blue action, white background and small radii.
Preserve its accessibility, safety and swipe behaviors. Keep single-card swipe mode
and add Browse furniture as a Discover mode; maintain Compare & learn as its explicit
mode, with two equally weighted cards, Choose this and Skip both actions.

## Tokens and shared architecture

CSS variables: background #FAF9F6, white cards, text #202622, secondary #717873,
navy #183A5A, gold #D6AD60. Use a darker muted text token for small copy to meet AA
contrast; reserve the supplied secondary gray for non-text decorative uses if needed.
System sans body, local Georgia editorial headings; 4/8/12/16/24/32/48/64 spacing,
12px controls, 20px cards, restrained shadows and 160–200ms interactions.
Centralize these in globals.css with Tailwind theme aliases. Reuse Shell, Icon,
FurniturePhoto, ListingCard and EmptyState; extract FurnitureGrid and LoadingState.
Keep dimensions/aspect ratios stable, image fallback, 44px touch targets, live errors,
visible focus, aria-pressed choices and reduced-motion support.

## Pages and behavior

- Home and Saved: refined hero, larger cards, readable filters, unified grid.
- Discover: preserve swipe and keyboard behavior, expose a filtered listing grid mode.
- Compare: large equal cards, prominent prices/conditions and Choose this controls,
  separate save/details, Skip both, real learned count only, proper loading/error/empty
  states. Change presentation and labels only; do not alter learning/API logic.
- Detail: large gallery with selected thumbnails, clear facts, seller/contact panel.
- Listing form: white panel, labeled photo/details sections and selection feedback.
- Inbox: readable conversation rail, navy outgoing bubbles, compact message metadata.
- Profile/auth: same forms, panels, tabs and safety hierarchy. Existing auth stays intact.
- Error, not-found, gated and loading views inherit shared state styling.

## Responsive strategy

Max content 1280px; desktop 3 columns (4 on wide screens), tablet 2, mobile 2 browse
cards. Comparison stays equal side-by-side above 600px and stacks on narrow mobile
for usable photo and text sizes. Desktop filters in a sidebar; mobile filters toggle.
Mobile bottom navigation keeps safe-area padding; forms/details/profile stack, inbox
uses a scrollable conversation section. Wrap long titles and messages; minmax(0,1fr)
and min-width:0 prevent overflow. Test 375/768/1280px plus 320px stress coverage.

## Exact files

Modify `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ui.tsx`,
`browse.tsx`, `discover.tsx`, `preference-discovery.tsx`, `listing-form.tsx`,
`listing-detail.tsx`, `inbox.tsx`, `profile.tsx`; update comparison label expectations in
`tests/e2e/preferences.spec.ts`. Add `tests/e2e/redesign.spec.ts`,
`docs/marketplace-design-system.md`, `docs/design-implementation-report.md` and this plan.
No changes to lib, API, ml, schema, auth implementation, Firebase config or security rules.

## Verification and review

Run existing unit tests, typecheck, build, Playwright. Check for lint script before
running (none exists in initial package.json). Capture screenshots of home, Discover
grid/swipe, compare, saved empty/populated, details, form, profile and inbox empty/chat
at representative widths using existing Playwright setup. Inspect the captures.
Test keyboard focus, navigation, save/choose/skip, filters, upload, messaging and image
fallback; test auth-dependent rendering with an isolated UI harness or emulator where
feasible, keeping fixture data confined to tests. Record precise limits for real Auth
or production persistence. Review diff against design.md and confirm backend files
match the pre-redesign state.
