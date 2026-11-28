# Aggie Marketplace ? Sophia's design system

This specification supersedes the historical brief retained below. The user approved the five references in design/mockup_folder/ on 2026-11-24. See docs/mockup-ui-implementation.md for the audit and integration boundaries.

| Token | Value | Usage |
| --- | --- | --- |
| --action | #0066FF | Primary actions and selected controls |
| --secondary / --muted | #4A4A4A | Supporting text |
| --gold | #D6AD60 | Tertiary accent and furniture borders |
| --background / --white | #FFFFFF | Flat page and card surfaces |
| --surface | #F6F7F8 | Subtle panels |
| --border | #E1E4E8 | Thin control borders |
| --success | #167347 | Condition badge |
| --navy | #203A4F | Product price and relevant action icons |
| --radius-control | 4px | Standard controls |
| --radius-card | 20px | Cards |

Typography uses system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif. H1: 36px/700; H2: 24px/700; body: 16px/24px; supporting copy: 14px/20px. Mobile page titles may reduce to 28px. Product card headings use 18px/700 to preserve the mockup hierarchy.

Spacing tokens: 4, 8, 12, 16, 24, 32px. Flat white surfaces, thin borders, minimal shadows, visible focus and hover states, 44px minimum interactive targets. No external font or UI package is required. Tailwind theme aliases and root CSS variables are shared across routes.

The primary swatch in color.png visually appears navy while its printed value is #0066FF; the written token wins. Page mockup corners appear smaller than the design-system's 20px card radius; use the written radius. Existing homepage composition and team-owned flows are retained while inheriting shared tokens.

The standalone `src/components/furniture-card.tsx` exports `FurnitureCard` and `FurnitureCardProps`. It uses the existing marketplace provider for saved state. Optional props are `side`, `busy`, `onPick`, `showSellerPhotos`, `eager` and `className`. Card styling works outside Discover; only page layout is scoped to `.mockup-discovery`. A listing ID change resets local card state. Empty photo lists use the existing placeholder.

On multi-photo cards, horizontal touch gestures over the image navigate photos; vertical gestures scroll the page. In Swipe mode, gestures outside the image and single-photo image gestures retain the existing listing actions. Desktop dragging still acts on the listing, while buttons and thumbnails navigate photos. Photo gestures never save, reject or train preferences.

Browse, Saved, Swipe and Compare use `src/components/filter-controls.tsx` for category radios, price inputs, condition and pickup dropdowns, and Reset all. `ShoppingFilters` and `matchesShoppingFilters` in `src/lib/domain.ts` define shared eligibility; `comparisonConstraints` adapts those selections to the existing preference API. Discovery retains its minimum-price control. Only supported listing categories and pickup areas are offered. Filter panels collapse on smaller screens; Discovery uses its existing accessible drawer.

FurnitureCard owns photo navigation, condition badge, a separate saved control and detail link. A comparison selection uses its own explicit button so photo/save actions never train preferences. FilterSidebar and ShortlistPanel share the existing listing and saved state. Layout and responsive rules are scoped under .mockup-discovery to avoid replacing unrelated team pages.

---

## Historical brief (superseded)

# Aggie Marketplace — Global UI Design System and Redesign

We are redesigning the entire Aggie Marketplace interface around a premium, minimalist, furniture-focused design aesthetic.

The selected visual reference is Option A: Head-to-Head Furniture Comparison, featuring large furniture photography, two clean cards, warm neutral backgrounds, understated borders, elegant typography, and clear action buttons.

Apply this design language consistently throughout the website.

## Phase 0 — Git

Inspect the existing working tree and branch history.

Create and switch to:

`feature/marketplace-ui-redesign`

Branch from the latest committed version that includes the required preference learning functionality, preserving uncommitted work. Do not overwrite, merge, push, or deploy without permission.

## Phase 1 — Research

Read:

- `AGENTS.md`
- `SKILL.md`
- `AGGIE_DESIGN.md`
- `learning_module.md`
- Relevant UI components and styling files

Inspect the existing Next.js app, Tailwind configuration, `src/app/globals.css`, navigation, layouts, discovery pages, listing components, inbox, and profile pages.

Identify current design inconsistencies and reusable UI elements.

## Phase 2 — Design system

Build a consistent global design system.

Use these starting tokens:

- Background: `#FAF9F6`
- Surface: `#FFFFFF`
- Primary text: `#202622`
- Secondary text: `#717873`
- Primary accent: `#183A5A`
- Secondary accent: `#D6AD60`

Use consistent typography, spacing, shadows, borders, card radii, button variants, forms, and image ratios.

Ensure sufficient color contrast, keyboard accessibility, clear focus states, and reduced-motion support.

Make these values reusable through existing CSS variables or theme configuration.

Create `docs/marketplace-design-system.md`.

## Phase 3 — Global implementation

Apply the design system to:

1. Global navigation and page layout.
2. Homepage and Discover.
3. Head-to-head Compare & Learn interface.
4. Furniture listing cards.
5. Listing detail pages.
6. Create Listing forms.
7. Messages and Inbox.
8. Saved listings.
9. Profile and account pages.
10. Shared loading, empty, and error states.

For Compare & Learn, prioritize large equal-size cards, easy side-by-side comparison, visible prices and conditions, clear selection buttons, Skip Both, and responsive mobile behavior.

Create reusable components where appropriate instead of duplicating styles.

Preserve all existing functionality, API contracts, Firebase authentication, listing data, messages, and preference learning behavior.

Do not change the machine learning algorithm as part of this UI redesign.

## Phase 4 — Testing

Run existing lint, TypeScript checks, production build, and UI tests.

Use Playwright to test major user flows where configured.

Verify responsive layouts at representative mobile, tablet, and desktop widths.

Check keyboard navigation, image loading, overflow, contrast, empty states, error states, and loading states.

Fix regressions introduced by the redesign.

## Phase 5 — Review

Review all changed pages for visual consistency and usability.

Document:

- Design tokens
- Shared components
- Pages updated
- Tests executed and actual results
- Remaining limitations
- Local verification steps

Do not stop after planning. Implement and test the redesign.

Do not push, merge, or deploy.

The goal is a cohesive, polished Aggie Marketplace experience, with the same premium minimalist design language across the entire application.