# Preview image assets

All nine PNGs were generated with the **built-in imagegen tool**, copied into this workspace, and visually inspected. They are illustrative preview assets, not photographs of actual student listings. Original generated files remain in the tool's output directory. Next.js serves optimized responsive copies.

## Hero

File: `public/images/hero.png`

Prompt:

> Use case: photorealistic-natural. Asset type: a wide website hero photograph for a UC Davis student secondhand furniture marketplace. Primary request: warm natural-light photograph of a modest, inviting student apartment furnished with a well-kept beige linen compact sofa, small oak coffee table, simple floor lamp and a plant. Honest used furniture with slight natural texture, affordable lived-in home, not luxury interior. White walls, sunny Davis afternoon, light wood floor, warm neutral upholstery. Landscape composition focused on the sofa and table, no people, no text, no logos, no watermark. This is illustrative local preview imagery, not a real sale listing.

## Sample items

Each item used this exact prompt template, substituting the subject from the table:

> Use case: product-mockup. Asset type: illustrative sample listing photograph for a secondhand student furniture marketplace. Generate one square natural-light product photograph of SUBJECT. Show the entire furniture item clearly, centered in a modest apartment against a plain warm white wall and light wood floor. Honest affordable used furniture, subtle natural texture, soft daylight, eye-level three-quarter view, no dramatic effects, no decorations covering the item, no people, no writing, no logos, no watermark. This is fictional preview imagery, not a real item for sale.

| File | SUBJECT |
| --- | --- |
| `public/images/sofa.png` | a compact beige linen two-seat loveseat with simple wood legs, slightly worn but clean |
| `public/images/desk.png` | a simple solid light oak study desk with a flat rectangular top and four legs, no computer or books |
| `public/images/chair.png` | a warm gray upholstered reading chair with natural wood legs |
| `public/images/nightstand.png` | a natural oak bedside table with one drawer and simple wooden legs |
| `public/images/lamp.png` | a simple tall floor lamp with an off-white fabric drum shade and slim metal stand |
| `public/images/table.png` | a small round light oak dining table without chairs |
| `public/images/shelf.png` | an empty medium-height four-shelf wooden open bookcase with slight edge wear |
| `public/images/bed.png` | a simple light wood twin bed frame without mattress or bedding |

`furniture-placeholder.svg` is a code-native accessibility fallback, not a product image.
