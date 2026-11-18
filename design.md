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