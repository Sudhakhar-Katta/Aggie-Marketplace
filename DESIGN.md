---
name: Aggie Furniture Plus
description: A modern campus app for buying and selling used furniture between UC Davis students.
colors:
  navy: "#0A2342"
  navy-deep: "#061833"
  navy-soft: "#1C3A63"
  lime: "#D4FF4F"
  lime-press: "#C2F032"
  canvas: "#F5F6F3"
  surface: "#FFFFFF"
  surface-sunk: "#ECEEF0"
  text: "#0A2342"
  text-muted: "#4F5B6B"
  line: "#DDE1E6"
  condition-green: "#167347"
  danger: "#B42318"
  danger-soft: "#FDECEA"
typography:
  display:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 5vw, 3.5rem)"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "clamp(1.625rem, 3vw, 2rem)"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.5
  small:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
  label:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.01em"
  price:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1
    fontFeature: "\"tnum\" 1"
rounded:
  sm: "8px"
  control: "12px"
  card: "20px"
  sheet: "28px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
  "12": "48px"
  "16": "64px"
components:
  button-primary:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    padding: "12px 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.navy-soft}"
  button-accent:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "12px 20px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "12px 20px"
    height: "44px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 14px"
    height: "44px"
  chip-selected:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.surface}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "0"
  price-tag:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.surface}"
    typography: "{typography.price}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  price-tag-free:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.navy}"
  condition-badge:
    backgroundColor: "{colors.condition-green}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "12px 14px"
    height: "48px"
  tab-bar:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.surface}"
    rounded: "{rounded.sheet}"
    height: "64px"
---

<!-- TARGET SYSTEM: written for the approved "Direction C: Modern campus app" (2026-11-27) before it is implemented.
The fixed decisions are Manrope, navy #0A2342, lime #D4FF4F, bento category tiles, photo-first borderless cards
with the price on the photo and one soft shadow, and a floating phone tab bar. Every other exact value (neutrals,
type scale, radii, shadow, motion) is a proposal derived from those decisions. The original redesign-plan.md was
not available. Re-run /impeccable document after Phase 3 to record the shipped values. -->

# Design System: Aggie Furniture Plus

Supersedes `design.md` ("Sophia's design system", 2026-11-24; still in git history) and `AGGIE_DESIGN.md`. It keeps four things from Sophia's system: the green condition badge, the save heart on the photo, a prominent price, and the filter rail.

## Overview

**Creative North Star: "Modern Campus App"**

This should feel like the shopping app a student actually wants on their home screen. Deep navy carries the trust: headers, primary actions, the tab bar and the price. A single shot of lime carries the energy, and it only ever sits on navy or behind navy text. Everything else is a warm off-white canvas where furniture photos are the loudest thing on the screen. The interface chrome stays in the background until you reach for it.

Pages are built around photos, not boxes. Cards have no border; one soft navy-tinted shadow separates them from the canvas. Categories are bento tiles, not a dropdown. On a phone the primary navigation floats as a navy pill above the content, with Sell in lime at its center. Headings are short, heavy Manrope. Each page gets one heading and, at most, one line under it. There is no label, slogan and tagline stack.

The old look is the anti-reference: system font, link-blue `#0066FF`, white boxes with 1px grey borders, and equal sizes everywhere so nothing leads the eye.

**Key Characteristics:**
- Navy + lime on a warm canvas; lime is rare and always paired with navy.
- Photo-first, borderless cards with the price on the photo.
- Heavy Manrope headings, medium-weight body, tabular prices.
- Pills for actions and chips; generous 20px card corners.
- One soft shadow, plus a lift on hover. No hairline boxes.
- Floating navy tab bar on phones.

## Colors

A two-color brand (deep navy for trust, electric lime for energy) set on a warm off-white canvas.

### Primary
- **Campus Navy** (`navy`): text, primary buttons, selected chips, price tags, the header's active pill, the phone tab bar, and message bubbles you sent. It's the voice of the app.
- **Night Navy** (`navy-deep`): pressed state for navy controls and the darkest band of the landing hero.
- **Dusk Navy** (`navy-soft`): hover state for navy controls and secondary fills on navy surfaces.

### Secondary
- **Quad Lime** (`lime`): the Sell action, the "Free" price tag, the progress fill on navy, the focus ring on navy surfaces, and the active tab indicator. Under 5% of any screen.
- **Pressed Lime** (`lime-press`): pressed and hover state for lime controls.

### Neutral
- **Canvas** (`canvas`): page background.
- **Card White** (`surface`): cards, sheets, inputs, and the header.
- **Sunk Grey** (`surface-sunk`): photo placeholders, skeletons, and unselected segmented controls.
- **Ink** (`text`): body text (same value as Campus Navy).
- **Slate** (`text-muted`): supporting text. About 7:1 on white.
- **Hairline** (`line`): input borders and dividers only, never around a card.

### Semantic
- **Condition Green** (`condition-green`): the condition badge (white text, about 5.9:1), kept from Sophia's system.
- **Alert Red** (`danger`) on **Alert Wash** (`danger-soft`): inline errors and destructive confirmations.

### Named Rules
**The Lime Leash Rule.** Lime appears only on a navy surface or behind navy text. Lime text on white, or a lime fill with white text, is forbidden (about 1.1:1).

**The One Shot Rule.** One lime element leads each screen: the Sell button, a Free tag, or a progress fill. If two compete, the one that isn't the primary action becomes navy.

## Typography

**Display Font:** Manrope (with system-ui, sans-serif), loaded with `next/font/google`.
**Body Font:** Manrope.

**Character:** A geometric, slightly rounded grotesk. At weight 800 the headings feel friendly and confident. At weight 500 the body text stays crisp on small screens.

### Hierarchy
- **Display** (800, 36–56px fluid, 1.05, −0.03em): the landing hero only.
- **Headline** (800, 26–32px fluid, 1.15, −0.02em): one per page, as the page heading.
- **Title** (700, 18px, 1.3): card titles (2-line clamp), section headings, and sheet titles.
- **Body** (500, 16px, 1.5): running text. Keep lines to 65ch at most.
- **Small** (500, 14px, 1.43): meta info such as area, time and seller name.
- **Label** (700, 13px, +0.01em, sentence case): chips, badges, tab labels and buttons.
- **Price** (800, 20px, tabular numerals): every price, everywhere.

### Named Rules
**The One Line Rule.** A page heading gets at most one supporting line, and no eyebrow labels above it.

**The Price Speaks Loudest Rule.** On a card, the price is the heaviest text. The title is 700 and the price is 800.

## Layout

Phone-first. Content runs in a single column with 16px gutters at 375px, 24px at tablet, and a centered max width of 1200px on desktop. Spacing follows a 4px base (4, 8, 12, 16, 24, 32, 48, 64). Sections are 32px apart on phones and 48px on desktop.

- **Browse grid:** 2 columns at 375px, 3 at 768px, 4 at 1200px or wider, with 12px gaps on phones and 16px on desktop. The filter rail sits on the left from 1050px up and becomes a bottom sheet on phones.
- **Bento category tiles:** a 2×2 grid on phones (Seating, Desks & tables, Beds, Free) and a single row on desktop. Each tile is an image plus a label. A count appears only if it's computed from listings that aren't hidden.
- **Budget chips:** a single row that scrolls sideways. It never wraps and never resets the category tile.
- **Header:** compact and sticky (56px), with a pill nav. From 768 to 1050px the brand subtitle is hidden and Sell collapses to an icon.
- **Phone tab bar:** floats 12px above the bottom safe area, inset 12px from each side. Content gets matching bottom padding so nothing hides under it, toasts included.

## Elevation & Depth

Depth comes from one soft, navy-tinted shadow and from cards sitting on a darker canvas. Hairline borders aren't used for depth.

### Shadow Vocabulary
- **Rest** (`0 1px 2px rgba(10,35,66,.06), 0 6px 20px rgba(10,35,66,.07)`): cards and the header once you scroll.
- **Lift** (`0 2px 4px rgba(10,35,66,.08), 0 14px 32px rgba(10,35,66,.12)`): card hover or focus, plus a 2px rise.
- **Float** (`0 10px 30px rgba(6,24,51,.28)`): the phone tab bar, sheets and toasts.

### Named Rules
**The No Box Rule.** Cards never get a border. If a surface needs separation, it gets the Rest shadow or a canvas gap, not a 1px line.

## Shapes

Soft and friendly. Cards and photos use 20px corners, inputs 12px, sheets 28px at the top, and every button, chip, tag and badge is a full pill. Photos are clipped to the card's top corners. On listing detail, photos keep their own 20px radius.

## Components

### Buttons
- **Shape:** full pill (999px), 44px minimum height, label text.
- **Primary:** navy fill with white text. Hover uses Dusk Navy; pressed uses Night Navy and scales to 0.98.
- **Accent (Sell only):** lime fill with navy text.
- **Secondary:** white fill, navy text, with the Rest shadow instead of a border.
- **Focus:** a 3px ring with a 2px offset, navy on light surfaces and lime on navy surfaces.

### Chips
- **Style:** white pill with navy label text and a hairline border (the one place a border is allowed, so chips read as tappable).
- **Selected:** navy fill, white text, and a check icon. This is the one selected state used everywhere.

### Cards / Containers
- **Listing card:** photo on top (4:3), 20px corners, no border, Rest shadow. A navy price tag sits on the photo's lower left (lime with navy text for Free), and the save heart sits upper right. Below the photo: the title (2-line clamp), then the condition badge and area. It lifts on hover. Compare and Swipe are variants of the same card.
- **Panels** (forms, profile, purchase): white, 20px corners, Rest shadow, 24px padding.

### Inputs / Fields
- **Style:** white fill, hairline border, 12px corners, 48px height, with the label above the field.
- **Focus:** navy border plus a navy focus ring.
- **Error:** red border with an inline message below, linked with `aria-describedby`.

### Navigation
- **Header:** white with a navy logo mark. Nav items are pills; the active one is navy-filled. The Sell pill is navy with white text (lime is reserved for the phone tab bar).
- **Phone tab bar:** a floating navy pill (64px) with five slots: Home, Browse, Sell, Saved, Inbox. Sell is a raised lime circle with a navy icon. The active tab shows a lime dot and white label; inactive tabs are white at 70% opacity.

### Signature: Compare
Two cards side by side, with "Neither" as a quiet secondary pill centered underneath. Goal progress is a navy track with a lime fill and stays visible above the pair.

## Do's and Don'ts

### Do:
- **Do** let the photo fill the card's full width and put the price on it.
- **Do** keep lime on navy or behind navy text (The Lime Leash Rule).
- **Do** use the Rest shadow for separation and the Lift shadow for hover.
- **Do** keep every target at least 44px and give every control a visible focus ring.
- **Do** turn off all motion under `prefers-reduced-motion`, including smooth scroll and card lift.
- **Do** keep hover and press transitions to 150–200ms (`cubic-bezier(.2,.7,.2,1)`).

### Don't:
- **Don't** use `#0066FF`, system-font-only stacks, or 1px grey boxes around cards.
- **Don't** stack an eyebrow, title and tagline above a page heading.
- **Don't** show counts, distances, ratings or reviews that aren't computed from real data.
- **Don't** make the condition badge any color but Condition Green.
- **Don't** let a toast or sheet cover the phone tab bar's Sell button.
