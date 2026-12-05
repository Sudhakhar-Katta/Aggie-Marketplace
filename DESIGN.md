---
name: Aggie Marketplace
description: A student furniture marketplace for UC Davis. Scandinavian minimalism with a little neo-brutalism, photo-first on ivory.
colors:
  paper: "#FBFAF6"
  ivory: "#F5F1E8"
  ivory-deep: "#ECE6D8"
  ink: "#161513"
  ink-soft: "#3A3732"
  muted: "#67625A"
  hair: "#DCD6CA"
  danger: "#A4271B"
  danger-soft: "#F7E4DF"
typography:
  family: "Schibsted Grotesk (next/font, variable), system-ui fallback"
  display: { size: "clamp(40px, 5.6vw, 76px)", weight: 700, lineHeight: 0.98, letterSpacing: "-0.045em" }
  h1: { size: "clamp(32px, 4.2vw, 52px)", weight: 700, lineHeight: 1.04, letterSpacing: "-0.035em" }
  h2: { size: "22-28px", weight: 700, letterSpacing: "-0.025em" }
  body: { size: "16px", weight: 400, lineHeight: 1.5 }
  meta: { size: "14-15px", color: muted }
  price: { weight: 700-800, tabular numbers }
rounded: "0 everywhere"
borders: { rule: "1.5px solid ink", hairline: "1px solid hair" }
shadow: { hard: "8px 8px 0 ink (swipe card, chosen option, hovered Compare card); nothing else" }
---

# Design system: Aggie Marketplace

Approved by Satya on 2026-12-05 (canvas https://claude.ai/artifact/CVHHoAQQSPtzAzorW883dU). It replaces Direction C
(navy and lime) and the rejected "price tags" look. Satya rejected four earlier directions as looking "AI generated",
so the rules below are about restraint as much as style.

## The look in one paragraph

A paper-white page with ink type and ink rules. Every piece of furniture sits on the same ivory 4:5 tile with a 1.5px
ink border, and its price sits on the photo in a square black tag in the bottom-left corner. Words do the work that
icons, badges and colour usually do. One hard offset shadow is the only depth, and it means "this is the one in play"
(the swipe card, a chosen option).

## Photos

- **Lead photo:** the seller's first photo with the background removed, placed on ivory `#F5F1E8` at 4:5 on a shared
  baseline, with a faint contact shadow. The item's pixels are never retouched (rembg `birefnet-general-lite` + Pillow;
  see `src/lib/photos.ts` and the follow-up photo pipeline).
- **Fallback:** when the cutout fails its checks, the seller's whole photo sits uncropped on the same ivory tile, and
  in the preview a small "Seller photo" label says so.
- **Originals always follow:** the listing page and the swipe card show the cleaned photo first, then every seller
  photo, so buyers can see the real room and any wear.
- No generated imagery anywhere in the interface: no hero illustrations, no AI room shots.

## Layout

- Max width 1280px, page padding 40px (28px tablet, 20px phone).
- Grids: 4 columns desktop, 3 tablet, 2 phone; 40px/32px gaps on desktop.
- Sections are separated by an ink rule under a heading row (`.section-head`: title left, an underlined text link
  right). No cards inside cards; panels are rules, not boxes.

## Components

- **Name and logo (Satya, 2026-12-05):** "Aggie Marketplace". The logo is a cow sitting in an armchair, line art in
  ink (`LogoMark` in `ui.tsx`, `public/brand/aggie-marketplace-mark.svg`); the app icon is a simpler version on ivory
  (`src/app/icon.svg`, `apple-icon.png`).
- **Top bar:** the logo and "Aggie Marketplace" left; plain text links (Browse, Discover, Saved, Inbox), a thin
  divider, bold "Sell an item", then the student's name. The current page gets a 2px underline. No boxed buttons in the
  top bar.
- **Phone tab bar:** five text items (Home, Browse, Sell, Saved, Inbox); current = bold with a 3px ink bar on top.
- **Buttons:** square. Primary = ink fill, paper text. Secondary = 1.5px ink outline. Back/Skip/Cancel are underlined
  text links, never buttons.
- **Tabs and segmented controls:** category tabs are text with an underline; budget/condition/move timing are joined
  square segments; categories in onboarding are square checkboxes.
- **Tile (`ListingCard`):** `TilePhoto` + `PriceTag` + title, "Condition · Area", and a small underlined "Save".
- **Swipe/Compare card (`FurnitureCard`):** photo with thin progress segments on top (tap left/right half for the
  previous/next photo), then title and large price, meta line, description.
- **Counts:** a small black square with a white number.
- **Empty states:** a heading, one sentence, one action. No pictures.

## Don't

- Pills, rounded corners, icon circles, gradients, soft drop shadows, glassmorphism.
- Icons next to words (keep only search, close where a glyph is the clearest label).
- Eyebrow labels above headings, slogans, emoji, unicode glyphs as icons.
- Colour for meaning where a word works (condition is plain text, not a green badge).
- Sample or demo listings anywhere outside preview mode.
