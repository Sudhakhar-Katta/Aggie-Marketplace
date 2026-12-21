---
name: Aggie Marketplace
description: A student furniture marketplace for UC Davis. "Lilac mix": the Jan 11 flyer's lilac and ink on a white page, ivory photo tiles, one serif italic word per big heading.
colors:
  paper: "#FFFFFF"
  lilac: "#B4A7FF"
  lilac-soft: "#EFEBFF"
  ivory: "#F5F1E8"
  ivory-deep: "#ECE6D8"
  ink: "#161513"
  ink-soft: "#3A3732"
  muted: "#67625A"
  hair: "#DCD6CA"
  danger: "#A4271B"
typography:
  sans: "DM Sans (next/font), system-ui fallback"
  accent: "Instrument Serif italic, only inside <em> in an h1/h2, one word or short phrase"
  display: { size: "clamp(44px, 6.2vw, 84px)", weight: 700, lineHeight: 0.96, letterSpacing: "-0.045em" }
  h1: { size: "clamp(32px, 4.2vw, 52px)", weight: 700 }
  h2: { size: "24-38px", weight: 700 }
  body: { size: "16px", lineHeight: 1.5 }
rounded: { card: "14px", control: "10px", button: "pill" }
borders: { rule: "1.5px solid ink", bars: "2px solid ink under the top bar and around the hero/search" }
shadow: { hard: "6px 6px 0 ink (search box, swipe card, chosen option, hovered tile at 4px)" }
---

# Design system: Aggie Marketplace ("Lilac mix")

Satya picked "Lilac mix" on 2026-12-20 from seven directions modelled on the AggieWorks sites (Expresso, AggieWorks,
Cattlelog, Clubly, Moober, Dibs). It replaces the square "ivory" look of 2026-12-05 but keeps its ivory photo tiles and
black price tags. Gallery: https://claude.ai/artifact/HhjoNHUQdL6UGjoykEvcVU (direction 7). Satya rejected several
earlier looks as "AI generated", and called the stock photos and background cutouts AI-looking, so restraint still matters.

## The look in one paragraph

Lilac (`#B4A7FF`, the colour of the Jan 11 Instagram carousel) fills the top bar, the landing hero and the footer, each
edged with a 2px ink line. Everything else is a white page with ink type. Big headings are DM Sans with one word in
Instrument Serif italic ("Furniture from *other* Aggies."). Furniture sits on ivory 4:5 tiles with round corners and a
black price tag (lilac when free). Buttons are ink pills; primary links end in a lilac circle with an arrow. The search
box has a 2px ink border and a hard offset shadow.

## Pictures

- **Listings:** the seller's own photo. See `src/lib/photos.ts`. Don't add new cleaned cutouts or fake shadows until
  Satya has seen real phone photos in the layout.
- **Everything that isn't a listing** (landing hero, "Shop by room", the sell panel): the cowch logo and the line
  drawings in `public/images/drawings/` (ink, 5px stroke, white fills, same style as the cowch). Never stock or
  generated images.

## Components

- **Logo:** the "cowch" (cow in an armchair), `LogoMark` in `ui.tsx` and `public/brand/cowch.svg`.
- **Top bar:** lilac, logo + name left, text links (current page underlined), "Sell an item" as an ink pill, then Profile.
- **Phone tab bar:** white, five text items; Sell is a lilac pill with an ink outline.
- **Buttons:** pill. Primary = ink fill, white text; `a.button.primary` also gets the lilac arrow circle (add
  `no-arrow` to opt out). Secondary = 1.5px ink outline on white. Back/Skip/Cancel stay underlined text links.
- **Chips and category tabs:** outlined pills; selected = ink fill.
- **Tile (`ListingCard`):** `TilePhoto` (14px corners) + `PriceTag` inset 10px + title, "Condition · Area", small "Save".
- **Panels:** 1.5px ink outline with 14px corners (filters, facts, inbox, sign-in). Empty states sit on lilac-soft.
- **Footer:** lilac band with the wordmark and "Furniture from students, *for* students."

## Don't

- Gradients, glows, soft drop shadows, glassmorphism, emoji, eyebrow labels, slogans.
- More than one serif word per heading, or serif in body text.
- Lilac for meaning (errors stay danger red; condition is plain text).
- Sample or demo listings anywhere outside preview mode.
