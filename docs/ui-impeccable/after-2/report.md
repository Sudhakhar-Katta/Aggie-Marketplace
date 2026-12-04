# Impeccable round 2: after

Branch `claude/project-thread-pbaohf`, 9 commits on top of `main` (c9ecd6c). Not pushed.
Baseline: `docs/ui-impeccable/round-2-baseline.md`, `.impeccable/baseline-2/`. After: `.impeccable/after-2/`.
Measured in preview mode against a production build (`next build` + `next start`). Live (aggiemarketplace.com) is blocked from this environment, so nothing below was measured on live.

## Numbers

| Check | Before | After |
| --- | --- | --- |
| Browse 1280×800, first card bottom (no setup / with setup) | 853 / 913 px (row cut off) | 755 / 755 px (first row fully visible) |
| Browse 390×844, first card top (no setup / with setup) | 592 / 652 px | 464 / 524 px (photo on the first screen) |
| Card height spread, first 8 cards (1280 / 390) | 0 / 43 px | 0 / 0 px |
| Places one budget filter shows on Browse | 4 | 1 control + 1 chip |
| Compare 1366×768, Neither button bottom | 792 px (below the fold) | 744 px |
| Detector, rendered (7 routes × 2 sizes) | 2 advisory (unbalanced heading, /browse 390) | 0 |
| Detector, source advisories | 159 | 128 (CSS cleanup removed dead off-ramp values) |
| globals.css | 134 KB | 117 KB (647 dead declarations, 0 pixel diffs in 70 shots) |
| Category tile images | 3 × ~2 MB PNG through the optimizer | 3 × 14–19 KB WebP, served as is |

Critique scores (my own pass with the same rubric as the baseline; not an independent review):
Browse 24 → 32/40 · Card 22 → 28/32 · Landing 20 → 25/28 · Compare 26 → 33/40 · Saved 22 → 31/36 · Sign in 28 → 33/36.

## Per step

1. Cards (`44e80b2`): `src/lib/listing-display.ts` (+ unit tests), `ui.tsx`, `furniture-card.tsx`, `listing-detail.tsx`, `dashboard.tsx`, `discover.tsx`, `discovery-components.tsx`, `globals.css`.
2. One filter model (`5366b92`): `src/lib/filter-chips.ts` (+ tests), `src/components/filter-bar.tsx`, `browse.tsx`, `discover.tsx`; removed `setup-filter-chip.tsx` and `FilterSidebar`; e2e specs updated where the markup changed, helpers in `tests/e2e/filters.ts`.
3. Browse layout (`ec16dee`): `globals.css`, `browse.tsx`, `ui.tsx`, `domain.ts` (sold last under Recommended, + test), `public/images/tiles/`.
4. Compare (`438b615`): `furniture-card.tsx`, `globals.css`, `mockup-ui.spec.ts`.
5. Landing (`903dc9d`): `landing.tsx`, `globals.css`, `public/images/landing/`, `landing.spec.ts`. Built from the approved shape brief.
6. Saved + sign-in (`e5ccab8`): `browse.tsx`, `route-gates.tsx` (layout only; `GoogleSignIn` untouched), `globals.css`, `first-html.spec.ts`.
7. Sweep (`c5adc59`): `globals.css`.
8. CSS cleanup (`4ea147c`): `globals.css`, log in `css-cleanup.md`.

## Not fixed / open

- **Beds tile blank on live: cause not confirmed.** It renders locally in dev and production builds. The three tile PNGs are identical in format; the likeliest cause is the App Hosting image optimizer failing on 2 MB PNGs. The tiles now bypass the optimizer with ~20 KB WebP files, which removes that path either way. Check on live after deploy.
- Some selectors are still defined more than once (the cleanup only removed declarations that an identical later selector overrides).
- Phone Compare cards hide the facts line (as before) to keep the pair side by side.
- The 375px messaging step in `redesign.spec.ts` flaked once under parallel load and passed 3/3 alone (known flake in CLAUDE.md).

## Photos that don't show the item (not changed)

From Satya's live screenshots: the tunnel photo, the RGB bar lights, the street café. In the preview sample set (`src/lib/pixabay-listings.json`, `public/images/listings/`): "Folding table" (café chairs), "Tripod floor lamp" (a living room, lamp barely visible), "Wooden rocking chair" (a nursery scene), "Glass-top coffee table" (a sectional sofa room).

## Commands run

`npm run typecheck` · `npm test` (288 pass) · `npm run build` · full Playwright suite once against the build (101 passed, 25 skipped: emulator-only) · first-HTML specs against the build (13 passed) · `impeccable detect` on `src` and 7 routes × 2 sizes.
