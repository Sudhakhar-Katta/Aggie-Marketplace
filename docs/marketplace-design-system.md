# Aggie Marketplace design system

Implemented from `design.md`. Premium, restrained furniture browsing: warm surfaces,
editorial headings, large honest product photography and clear navy actions. Existing
product images are retained. No fonts, UI libraries or mock production data were added.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--background` | `#FAF9F6` | Page and navigation background |
| `--white` | `#FFFFFF` | Product cards, forms, account and detail panels |
| `--ink` | `#202622` | Primary text |
| `--secondary` | `#717873` | Reference secondary color; not small body copy |
| `--muted` | `#59615B` | Accessible secondary text on warm/white surfaces |
| `--action` | `#183A5A` | Primary actions, active navigation and focus |
| `--action-hover` | `#102D47` | Primary hover |
| `--gold` | `#D6AD60` | Active borders, small accents |
| `--gold-soft` | `#F5EDDC` | Quiet active backgrounds |
| `--surface` | `#F1EEE7` | Subtle inset/background panels |
| `--border` | `#E4E2DA` | Card and input boundaries |
| `--success` | `#167347` | Free listings and safety icons |
| `--radius-control` | `12px` | Buttons, inputs, chips |
| `--radius-card` | `20px` | Cards, major panels, image frames |
| `--shadow` | `0 4px 20px #20262206` | Restrained card elevation |

Tailwind `@theme inline` aliases use the same action/ink/muted/surface/border/success
colors. No additional theme package. The spacing scale is 4,8,12,16,24,32,48,64px.
Headings use local Georgia/Times, regular weight; body/controls use system sans.
Page titles use fluid sizing, body 16px, form text 14px, labels/metadata 12–14px.
Gold is an accent, not low-contrast paragraph text.

## Components and page coverage

- `Shell`: desktop navigation, active gold underline, mobile bottom navigation,
  preview disclosure, footer, skip link and toast. Existing SVG Icon library retained.
- `FurniturePhoto`: product photos, stable dimensions, descriptive alt and existing
  fallback. Images are never substituted with invented listings.
- `ListingCard` and `FurnitureGrid`: white surfaces, readable wrapping titles,
  prominent prices, condition badges, general pickup area and heart save control.
- `LoadingState` and `EmptyState`: consistent accessible skeleton/empty-state panels.
- `BrowsePage`: reusable full/embedded catalog, search, budget chips, filters and sort.
  Home keeps its split furniture hero; Saved reuses the catalog without the hero.
- `SwipeFurnitureCard`: each listing owns its gesture animation state. Existing
  left-skip/right-save gestures, explicit buttons and keyboard behavior remain.
- `PreferenceDiscovery`: Option A comparison with equal large desktop cards, stacked
  mobile cards, photos, condition/price/title, Choose this, Save, View details and
  Skip both. Live status contains only actual model counts; preview remains disclosed.
- Existing detail gallery, seller/contact panel, form, inbox/chat, account/auth forms,
  safety sections and error pages use the same global styles without backend changes.

## Responsive and interaction rules

1280px content max; desktop 3 product columns (4 above 1440px), tablet/mobile 2.
Below 768px: mobile navigation, collapsible filters, stacked details/profile/forms,
scrollable conversation list. Comparison uses two columns above 600px and stacks
below; shopping constraints use 4/2/1 columns across desktop/tablet/mobile.
The mobile hero stacks to retain a readable title and large photograph.

Minimum 44px interactive targets, persistent labels, visible navy focus rings,
aria-pressed controls, retained focus without automatic scroll after choosing,
loading aria-busy and live status/error messages. Card transitions are 180ms; hover
lift is 3px. Reduced-motion disables transitions, entry animation and smooth scroll.
Outgoing chat bubbles use navy with light timestamps. Long titles/messages wrap.

## Conflicts and boundaries

The requested design supersedes the older `AGGIE_DESIGN.md` palette and radii.
Accessibility and safety requirements remain. The new UI branch instruction overrides
the historical branch name in `learning_module.md`. No separate Option A image or
external design URL is present in design.md; fidelity is assessed against its written
tokens and requirements. No authentication, Firestore schema, API, ML mathematics or
Python package changes form part of this redesign.
