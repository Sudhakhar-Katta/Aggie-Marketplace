# Impeccable round 2: baseline and plan

Branch `claude/project-thread-pbaohf`, cut from `main` at `c9ecd6c` (2026-12-03). Preview mode
(`next dev`, no Firebase config). Two states were captured:

- **fresh**: empty `localStorage`.
- **setup**: a finished onboarding with budget "Under $100" and area "Central Davis", plus one saved
  listing. This is close to Satya's live screenshots.

Impeccable 4.13 (CLI `npx impeccable@4.13.0`). The skill bundle can't be downloaded from
impeccable.style in this environment, so the playbooks (`critique`, `audit`, `shape`, `distill`,
`layout`, `polish`, `harden`, `onboard`, `adapt`, `craft-floor`) were read from the public repo and
followed by hand. Critiques ran in this session, not in a separate reviewer.

## 1. Detector

| Scan | Findings |
|---|---|
| `src/` (source) | 159, all **advisory**: 108 font sizes off the DESIGN.md ramp, 29 colors not in DESIGN.md, 22 radii not in DESIGN.md. 0 slop rules. |
| 7 routes × 1280×800 and 390×844 (rendered) | 0, except 2 advisory `unbalanced-heading` on `/browse` at 390px. |

Raw JSON: `.impeccable/baseline-2/`. **The detector is almost clean.** What looks wrong is page
structure, which the detector can't see, so the critiques and measurements below carry this round.

## 2. Measurements (`/browse`, `.impeccable/baseline-2/measurements.json`)

| | 1280×800 fresh | 1280×800 setup | 390×844 fresh | 390×844 setup |
|---|---|---|---|---|
| Top of first card | 555px | 615px | 592px | 652px |
| Bottom of first card (fold 800 / 844) | 853px, cut off | 913px, cut off | 795px | 898px, cut off |
| Card height spread, first 8 | 0px | 0px | 43px | 43px |

- On a phone the first card starts at 652px, and the floating tab bar covers most of it.
- **Price controls on Browse: 4 places.** They are the 5 price chips, the "Free" tile, the
  "Maximum price" field in the filter sidebar, and the "From your setup" chip. Condition and area
  appear in both the sidebar and the setup chip.
- Before the first card, at 1280px: H1, a one-line subtitle, the search bar, 4 tiles, 5 chips, the
  setup row, and the results toolbar.
- Desktop cards are already equal height in preview. That's because preview has no
  "AI estimate" listings and no "Demo —" titles. On live (screenshot 06) heights vary.

## 3. Critiques (Nielsen heuristics, 0–4 each)

| Surface | Mode | Score | Band | Worst heuristics |
|---|---|---|---|---|
| Browse (top + grid) | Operate | **24/40** | Acceptable | 4 Consistency (price in 4 places) · 8 Minimalism (7 bands before results) · 7 Efficiency |
| Listing card | Operate | **22/32** | Acceptable | 4 Consistency (contain vs cover; phone vs desktop anatomy) · 8 Minimalism (letterbox bars, demo prefix) |
| Landing below the hero | Persuade | **20/28** | Acceptable | 8 Minimalism (template: three icon cards) · 4 Consistency ("Safe by design" repeats "How it works") |
| Discover Compare | Operate | **26/40** | Acceptable | 1 Visibility (progress line sits below the fold) · 4 Consistency (filters differ from Browse; scroll inside the page) · 8 Minimalism |
| Saved | Operate | **22/36** | Acceptable | 8 Minimalism (search, chips, setup, filters, sort around 1 item) · 3 Control (setup filters can hide things you saved) |
| Sign in | Operate | **28/36** | Good | 8 Minimalism (small card in a big empty area) |

### Priority issues

- **P1 · Browse, results start below the fold.** On a 1280×800 laptop no complete card is visible
  at first. Students come to see furniture, and they get a stack of controls instead.
- **P1 · Browse, Saved and Compare, one filter shown in up to four places.** "Under $100" appears
  as a selected chip, inside the setup chip, as the Filters badge and in the sidebar field.
  "Reset" (setup) and "Reset all" (sidebar) do different things, and nothing on screen explains
  the difference.
- **P1 · Cards, photos are letterboxed.** `object-fit: contain` in `.card-image img`,
  `.furniture-card-photo>img` and `.comparison-workspace .preference-photo img` adds grey side
  bars to portrait photos. The same lamp is letterboxed in the grid and in Compare.
- **P1 · Saved, setup filters apply to things you saved.** Because "From your setup" applies here
  too, a saved $120 couch outside Central Davis stays hidden.
- **P2 · Landing, the generic template.** "How it works" is three identical icon cards, and
  "Find what fits you" leaves an empty third column. "Safe by design" repeats two of the three
  steps. Nothing shows what makes the product different: Compare, the student-only sign-in and
  meetup spots.
- **P2 · Compare, a scroll area inside the page.** The filter rail has its own scrollbar
  (`max-height` + `overflow:auto`), and "Lighting · 0 comparisons learned." sits below the fold
  at 800px.
- **P2 · Card anatomy changes between sizes.** At 390px the condition badge and area wrap onto
  two lines, so phone cards vary by 43px.
- **P2 · Phone, the tab bar covers the footer.** On `/saved` at 390px it hides "Privacy".
- **P3 · Copy.** "11 finds" / "1 saved find".

### Live-only issues (from Satya's screenshots; these don't reproduce in preview)

- **"Demo — not for sale:" title prefix.** This comes from the live data, not the code: no source
  file, script or branch contains the string. Item 4 handles it at display time.
- **Blank Beds tile.** In preview the tile renders (see `setup-browse-1280x800-fold.png`). The tile
  images are 1.9–2.4 MB PNGs served through `next/image` on App Hosting. I can't reach
  `aggiemarketplace.com` from this environment, so I couldn't confirm why it fails. The most
  likely cause is the image optimizer failing or timing out on one of the 2 MB PNGs. Step 3
  replaces them with small pre-sized WebP files and drops the optimizer for them, which removes
  that risk either way.
- **Sold examples at the top, unrelated stock photos and duplicate photos.** These are listed for
  the owner in the final report.

## 4. Plan (one commit per step)

| # | Step | Fixes | Impeccable commands |
|---|---|---|---|
| 1 | **Card.** One 4:3 frame with `object-fit: cover` everywhere outside the detail gallery and photo viewer. Fixed anatomy on every size: photo, 2-line title, one meta line. "Demo" badge in the Sold spot. "Good · AI estimate" marker. Hide the area when a filter already fixes it and show "Listed 3 days ago" instead. New pure helpers `displayTitle`, `displayDescription`, `isDemoListing` and `listedAgo` in `src/lib/listing-display.ts`, with unit tests. Search still matches the stored title. | 3, 4, 5, 8 | `polish the listing card`, `harden` (portrait/landscape, 1 vs 8 photos, missing photo, long title) |
| 2 | **One filter model.** A compact bar: search, a category select, a price select and a "Filters" button with a count. Below it, one row of removable active-filter chips ("Under $100 ×", "Central Davis ×", "Good or better ×"). When the chips come from your setup the row starts with "From your setup" and ends with "Reset to my setup" / "Clear all". The sidebar radios become the "Filters" sheet. It keeps the "Maximum price" field and "Reset all", because e2e specs use them. The sheet traps focus, Esc closes it, and focus returns to the button. Compare uses the same bar and sheet, so there is no scroll area inside the page. Saved never applies the setup filters, and shows search/sort/filters only above 6 items. `ShoppingFilters` stays the single source of truth. | 2, 12, 14 | `distill the Browse header`, `adapt` |
| 3 | **Browse layout.** H1 and the filter bar on one band. Category tiles become a slim photo strip, or move below the first rows, whichever gets a full first row above the fold at 1280×800 and a full first card above the tab bar at 390×844. Under "Recommended", sold examples sort after available listings. Tile images become small WebP files. "11 results". | 1, 6, 7, 9 | `layout browse`, `adapt browse` |
| 4 | **Compare.** Two equal-height cards: photo, title, price, then 2–3 facts (category, condition, size) with the description clamped. "Choose this" is the clear action. "Neither" sits centred under both, and the progress line moves up next to the heading. | 13 | `critique` → `layout` → `polish` |
| 5 | **Landing below the hero.** I run `shape`, send you the result and **wait for your OK before building**. Working direction: replace the three icon cards with one horizontal story using real sample photos (find → compare → meet), and add a small working "Which would you rather have?" preview with two sample listings that links into Discover. "Safe by design" becomes a single trust band so nothing repeats. Tighter space under the hero. The "How it works" heading is asserted by `first-html.spec.ts`; I'll keep that text or update the spec. | 10, 11 | `shape`, then build, then `bolder` only if it still reads generic |
| 6 | **Saved + sign-in.** Saved: a small list shows just the cards, with a friendly state for 1–3 items. Sign-in: two columns on desktop (Google sign-in + help on the left, a photo with the three trust points on the right); phone unchanged. `GoogleSignIn` untouched. Also fixes the phone tab bar covering the footer. | 14, 15 | `onboard`, `adapt` |
| 7 | **Sweep.** `audit` on every route; fix every P0/P1. `harden` for long titles, $0, missing photos and slow loads. | all | `audit`, `harden` |
| 8 | **`globals.css` cleanup.** Remove the earlier rules that round 1's appended blocks override, so each selector is defined once. No visual change, proven by pixel diffs of every route before and after. | — | `extract` (read-only check) |

Checks after the build: `npm run typecheck`, `npm test`, `npm run build`, the e2e suite once
(failing specs re-run alone), then the same scans, critiques and measurements into
`.impeccable/after-2/` and `docs/ui-impeccable/after-2/`.
