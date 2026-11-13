---
name: Aggie Furniture Marketplace — Flat Design Adaptation
version: "1.0"
source_inspiration: https://designmd.app/library/flat-design/
---

# Design principles

Mobile-first, accessible, affordable-furniture marketplace for UC Davis students. Product imagery, prices, and clear actions are the priority. Use a clean 2D interface, solid colors, lightweight borders, strong hierarchy, and restrained motion. This is an original project-specific adaptation, not the original DesignMD download.

# Tokens

- Primary text: `#1A1A1A`
- Secondary text: `#4A4A4A`
- Action: `#0066FF`
- White surface: `#FFFFFF`
- Subtle surface: `#F6F7F8`
- Success: `#167347`
- Border: `#E1E4E8`
- Font: system UI sans-serif
- Body: `16px`, line height `1.5`
- Page title: `36px`, `700`
- Section title: `24px`, `700`
- Radius: `4px` controls, `8px` cards
- Spacing scale: `4, 8, 12, 16, 24, 32px`
- Transitions: `150–200ms ease`; respect reduced-motion preference

# Layout

- Mobile: top search, featured budget filters, 2-column item grid, bottom navigation.
- Desktop: top navigation, filters sidebar, 3–4-column item grid, full-width content max `1280px`.
- Default sorting: lowest price or recommended; make sort visible and user-controlled.
- Cards show large accurate photo, prominent price, title, condition, general pickup area, save button.
- Offer a 'Free' category and quick filters such as 'Under $25' and 'Under $50'.

# Discover swipe mode

- Separate Discover tab; never require swiping to find an item.
- On phones: drag left to skip, right to save.
- On desktop: labeled Skip/Save buttons, arrow keys, optional drag.
- Always provide equivalent clickable buttons and visible feedback.
- Swipes should not initiate a purchase or payment.
- One card at a time, with price, item dimensions, condition, area, and view-details action.
- Preserve keyboard focus, provide accessible labels, and avoid relying only on color.

# Screens

1. Landing and onboarding
2. Browse/search + filters
3. Listing details
4. Discover swipe
5. Saved listings
6. Create/edit listing
7. Inbox/chat
8. Purchase request/confirmation
9. Profile and safety/reporting

# Safety and trust

- Require university email confirmation for account access, but do not call users 'guaranteed safe'.
- Show general pickup area publicly, not exact personal addresses.
- Support reporting, blocking, and basic moderation.
- Explain that external payments are not verified by the platform.

# Component standards

- Buttons: at least `44px` touch targets; visible text labels for critical actions.
- Forms: persistent labels, inline error messages, clear save/cancel states.
- Cards: high contrast, subtle border, no decorative heavy effects.
- Loading: skeletons matching card size; meaningful empty states.
- Images: lazy load, consistent aspect ratio, alt text, no stretched photos.
- Performance: avoid heavy motion and large bundles.

# Implementation guidance

Use shared React components with Tailwind CSS (or equivalent responsive CSS). Use semantic HTML, support keyboard and screen-reader access, and test at 375px, 768px, and 1280px widths. Read this file before implementing any UI.
