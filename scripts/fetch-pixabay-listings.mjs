// Builds 60 fictional preview listings with real furniture photos from the Pixabay API.
// Photos are downloaded into public/images/listings/ (Pixabay forbids permanent hotlinking) and the
// listings are written to src/lib/pixabay-listings.json, which preview mode and seed:local read.
// Nothing here talks to Firebase.
//
//   npm run fetch:pixabay            (reads PIXABAY_API_KEY from the environment or .env.local; never prints it)
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnvFile } from "./lib/env.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const imageDir = path.join(root, "public", "images", "listings");
const outFile = path.join(root, "src", "lib", "pixabay-listings.json");

let key = process.env.PIXABAY_API_KEY;
if (!key && existsSync(path.join(root, ".env.local"))) key = parseEnvFile(await readFile(path.join(root, ".env.local"), "utf8")).PIXABAY_API_KEY;
if (!key) { console.error("PIXABAY_API_KEY is not set (environment or .env.local)."); process.exit(1); }

// [category, search query, title, price, dimensions, description]. 12 per category.
const specs = [
  ["Seating", "sofa", "Grey three-seat sofa", 120, "78 W × 34 D × 32 H in", "Roomy three-seat sofa with firm cushions. No stains or tears; the fabric has a little pilling on one arm. Needs two people to carry."],
  ["Seating", "sofa", "Mid-century loveseat", 90, "60 W × 31 D × 30 H in", "Compact loveseat with tapered wood legs. Fits a small apartment living room. Legs unscrew for transport."],
  ["Seating", "sofa", "Sleeper couch", 75, "72 W × 35 D × 33 H in", "Couch that folds out into a full-size bed, handy for visiting friends. The mechanism works smoothly."],
  ["Seating", "armchair", "Upholstered armchair", 55, "30 W × 32 D × 34 H in", "Comfortable armchair for reading or gaming. Light wear on the seat cushion, otherwise in great shape."],
  ["Seating", "armchair", "Accent chair with wood legs", 40, "27 W × 29 D × 32 H in", "Small accent chair that fits in a bedroom corner. Light enough to carry by yourself."],
  ["Seating", "office chair", "Ergonomic office chair", 45, "26 W × 26 D × 38-42 H in", "Adjustable height and tilt, mesh back. Used for one year of remote classes. All wheels roll smoothly."],
  ["Seating", "office chair", "Swivel desk chair", 25, "24 W × 24 D × 36 H in", "Basic swivel chair with padded seat. Gas lift holds its height. Some scuffs on the base."],
  ["Seating", "dining chair", "Set of two dining chairs", 30, "18 W × 20 D × 33 H in each", "Two matching wooden dining chairs. Sturdy, no wobble. Sold as a pair."],
  ["Seating", "bar stool", "Wooden bar stool", 15, "15 diameter × 29 H in", "Counter-height stool, solid wood. Good for a kitchen island or a tall desk."],
  ["Seating", "armchair", "Grey fabric armchair", 45, "31 W × 33 D × 33 H in", "Deep, comfortable armchair in grey fabric. No stains. Cushion is still firm."],
  ["Seating", "sofa", "Sectional sofa", 150, "96 W × 64 D × 33 H in", "L-shaped sectional with a chaise. Splits into two pieces for moving. Clean, smoke-free home."],
  ["Seating", "rocking chair", "Wooden rocking chair", 50, "24 W × 32 D × 40 H in", "Classic rocking chair, rocks quietly. A few small marks on the armrests."],
  ["Desks & tables", "wooden desk", "Writing desk with drawer", 60, "44 W × 22 D × 30 H in", "Clean writing desk with one shallow drawer for pens and chargers. Surface is free of scratches."],
  ["Desks & tables", "home office desk", "Compact study desk", 35, "36 W × 20 D × 29 H in", "Small desk that fits a dorm or shared room. Room for a laptop and a monitor."],
  ["Desks & tables", "office desk", "Computer desk", 45, "48 W × 24 D × 30 H in", "Wide desk with room for two monitors. Cable hole in the back. Disassembles with an Allen key."],
  ["Desks & tables", "standing desk", "Adjustable standing desk", 140, "48 W × 24 D × 28-46 H in", "Electric sit-stand desk with memory presets. Motor is quiet. Comes apart into frame and top."],
  ["Desks & tables", "dining table", "Four-seat dining table", 80, "48 W × 30 D × 30 H in", "Solid dining table for four. A few light scratches on the top. Chairs not included."],
  ["Desks & tables", "dining table", "Round kitchen table", 50, "36 diameter × 29 H in", "Round table that seats two to three. Good for a small apartment kitchen."],
  ["Desks & tables", "coffee table", "Wood coffee table", 40, "42 W × 22 D × 18 H in", "Low coffee table with a lower shelf for books and remotes. Some ring marks on the top."],
  ["Desks & tables", "coffee table", "Glass-top coffee table", 35, "40 W × 20 D × 17 H in", "Coffee table with a tempered glass top and metal frame. Glass has no chips."],
  ["Desks & tables", "side table", "Small side table", 15, "16 diameter × 22 H in", "Side table for next to the couch. Holds a lamp and a drink."],
  ["Desks & tables", "dining room", "Dining table with four chairs", 120, "48 W × 30 D × 30 H in", "Dining table with four matching chairs. Sturdy, no wobble. Selling as a set."],
  ["Desks & tables", "folding table", "Folding table", 20, "48 W × 24 D × 29 H in", "Folds flat for storage. Handy for study groups, game nights, or move-out sales."],
  ["Desks & tables", "kitchen table", "Farmhouse table", 110, "60 W × 34 D × 30 H in", "Heavy farmhouse-style table that seats six. Legs come off for transport."],
  ["Beds", "bed", "Queen bed frame", 120, "64 W × 84 L × 40 H in", "Queen frame with a headboard and wood slats. No box spring needed. Mattress not included."],
  ["Beds", "bed", "Full bed frame with headboard", 90, "56 W × 78 L × 42 H in", "Full-size frame with a padded headboard. All hardware included in a bag."],
  ["Beds", "bed", "Twin bed frame", 45, "41 W × 78 L × 14 H in", "Simple twin frame that works with any twin mattress. Disassembles flat."],
  ["Beds", "bedroom", "Platform bed", 100, "62 W × 82 L × 12 H in", "Low platform bed in a natural wood finish. Sturdy and squeak-free."],
  ["Beds", "bedroom", "Upholstered bed frame", 130, "64 W × 86 L × 48 H in", "Queen frame with a tall fabric headboard. Fabric is clean. Mattress not included."],
  ["Beds", "bedroom", "Metal bed frame", 40, "60 W × 80 L × 14 H in", "Black metal queen frame with room for storage bins underneath."],
  ["Beds", "bedroom", "Guest room bed frame", 70, "56 W × 78 L × 38 H in", "Full frame from a guest room, barely used. Mattress not included."],
  ["Beds", "daybed", "Daybed frame", 70, "42 W × 80 L × 36 H in", "Daybed that works as a couch by day. Twin mattress size."],
  ["Beds", "mattress", "Twin XL mattress", 60, "38 W × 80 L × 10 H in", "Medium-firm twin XL mattress. Always used with a protector, no stains."],
  ["Beds", "mattress", "Full memory-foam mattress", 110, "54 W × 75 L × 10 H in", "Memory-foam full mattress, about a year old. Smoke-free and pet-free home."],
  ["Beds", "bedroom nightstand", "Queen bed with nightstands", 160, "62 W × 82 L × 44 H in", "Queen frame plus two matching nightstands. Want it all gone together."],
  ["Beds", "loft bed", "Loft bed frame", 95, "42 W × 80 L × 68 H in", "Twin loft bed that frees up space underneath for a desk. Ladder included."],
  ["Storage", "dresser", "Six-drawer dresser", 85, "52 W × 18 D × 31 H in", "Wide dresser with six drawers that slide smoothly. Small scratch on the top."],
  ["Storage", "dresser", "Three-drawer dresser", 45, "30 W × 16 D × 30 H in", "Compact dresser that fits in a closet. Drawers are deep enough for sweaters."],
  ["Storage", "dresser", "Tall chest of drawers", 70, "32 W × 18 D × 48 H in", "Five drawers stacked tall to save floor space. Solid wood construction."],
  ["Storage", "bookshelf", "Five-shelf bookcase", 40, "30 W × 12 D × 70 H in", "Tall bookcase with five shelves. Comes with a wall anchor."],
  ["Storage", "bookshelf", "Low bookshelf", 25, "32 W × 12 D × 36 H in", "Short bookshelf that doubles as a TV stand. Light wear on the edges."],
  ["Storage", "shelves", "Wall shelving unit", 30, "24 W × 10 D × 60 H in", "Open shelving for plants, books, or kitchen storage. Easy to assemble."],
  ["Storage", "wardrobe", "Freestanding wardrobe", 90, "36 W × 20 D × 72 H in", "Wardrobe with a hanging rod and a shelf. Great if your room has no closet."],
  ["Storage", "cabinet", "Storage cabinet with doors", 55, "30 W × 15 D × 36 H in", "Cabinet with two doors and an adjustable shelf inside. Hides clutter well."],
  ["Storage", "nightstand", "Two-drawer nightstand", 25, "18 W × 16 D × 24 H in", "Bedside table with two drawers. One knob is a little loose but works fine."],
  ["Storage", "tv stand furniture", "TV stand", 40, "55 W × 16 D × 20 H in", "Low media console with two cubbies for consoles and a streaming box."],
  ["Storage", "shelf", "Floating wall shelf", 12, "24 W × 8 D in", "Floating wall shelf with mounting hardware. Holds books and plants."],
  ["Storage", "sideboard", "Sideboard", 75, "60 W × 16 D × 30 H in", "Low sideboard with sliding doors. Good as a TV console or dining room storage."],
  ["Lighting", "floor lamp", "Arc floor lamp", 45, "72 H in, 40 in reach", "Arc lamp that reaches over a sofa. Heavy marble base keeps it stable."],
  ["Lighting", "floor lamp", "Tripod floor lamp", 35, "60 H in", "Wooden tripod lamp with a linen shade. Soft, warm light."],
  ["Lighting", "lamp", "Wicker table lamp", 20, "20 H in", "Table lamp with a woven wicker shade that throws a warm, patterned glow. Bulb included."],
  ["Lighting", "lamp", "Ceiling light fixture", 35, "24 diameter in", "Modern six-globe ceiling light. Removed during a remodel; needs installation."],
  ["Lighting", "desk lamp", "Adjustable desk lamp", 15, "18 H in, adjustable arm", "Swing-arm desk lamp, good for late-night studying. LED bulb included."],
  ["Lighting", "desk lamp", "LED desk lamp", 18, "15 H in", "LED lamp with three brightness levels and a USB charging port."],
  ["Lighting", "pendant light", "Pendant light shade", 20, "14 diameter in", "Plug-in pendant light with a woven shade. Includes a long cord and hook."],
  ["Lighting", "wall lamp", "Wall sconce", 18, "10 H in", "Plug-in wall sconce with a fabric shade. No hardwiring needed."],
  ["Lighting", "pendant lamp", "Set of three pendant lights", 45, "6 diameter in each", "Three matching pendant lights with warm bulbs. Removed during a remodel; needs installation."],
  ["Lighting", "table lamp", "Rattan table lamp", 22, "16 H in", "Turned-wood lamp with a rattan shade and a warm glow. Cute on a desk or nightstand."],
  ["Lighting", "edison bulb", "Edison bulb pendant", 18, "6 diameter in", "Exposed-bulb pendant with a vintage-style filament bulb."],
  ["Lighting", "table lamp", "Matching floor and table lamps", 40, "Floor 60 H in, table 22 H in", "Matching floor lamp and table lamp with grey shades. Selling as a pair; bulbs included."],
];
if (specs.length !== 60) throw new Error(`Expected 60 specs, got ${specs.length}.`);

const areas = ["Central Davis", "North Davis", "South Davis", "West Davis", "On campus"];
const conditions = ["Like new", "Good", "Fair"];
const names = ["Alex", "Jordan", "Sam", "Taylor", "Riley", "Casey", "Morgan", "Jamie", "Avery", "Quinn"];

async function search(q) {
  const params = new URLSearchParams({ key, q, image_type: "photo", orientation: "horizontal", safesearch: "true", per_page: "200", order: "popular" });
  const response = await fetch(`https://pixabay.com/api/?${params}`);
  if (!response.ok) throw new Error(`Pixabay search "${q}" failed: HTTP ${response.status}`);
  return (await response.json()).hits ?? [];
}

// Pixabay search is loose ("bar stool" returns a monkey on stage), so a photo is only used when its tags
// name the item and don't point at people, food, or holiday scenes.
const wanted = [
  [/sofa|loveseat|couch/i, /sofa|couch/],
  [/chair|rocking|stool|bench/i, null],
  [/desk$|desk /i, /desk/],
  [/table$|table |dining room/i, /\btable\b/],
  [/mattress/i, /mattress/],
  [/bed|bunk|daybed|bedroom nightstand/i, /\bbeds?\b|bedroom/],
  [/dresser|drawers/i, /dresser|drawer|chest/],
  [/bookshelf|shel/i, /shel|bookcase/],
  [/wardrobe/i, /wardrobe|closet/],
  [/cabinet|sideboard/i, /cabinet|cupboard|sideboard|furniture/],
  [/nightstand/i, /nightstand|bedside|night table/],
  [/tv stand/i, /\btv\b|television/],
  [/shoe rack/i, /rack|shoe/],
  [/basket/i, /basket/],
  [/lamp|pendant|chandelier|lantern|bulb|string lights/i, /lamp|light|chandelier|lantern|bulb/],
];
const avoid = /\b(man|woman|men|women|people|person|child|children|boy|girl|baby|kid|food|coffee|cup|beans|drink|christmas|halloween|pumpkin|monkey|animal|dog|cat|street|town|concert|beach|nature|church|pews?|stadium|event|camp|concentration|prison|war|memorial|mickey|minnie|disney|easter|eggs?|bowling|sports?|crystal|ball|cards?|oil|kerosene|couple|love|restaurant|wedding|hotel|castle|cafe|museum|ghosts?|spooky|horror|haunted)\b/i;
// Photos whose tags pass but that don't show the item (found by reviewing a contact sheet).
const rejected = new Set([
  2791442, 620817, 1207834, 1868502, 6952959, 10455552, 820149, 4555818, 3542790, 2596809, 1147815, 5112714,
  8594725, 3043042, 3104355, 6894507, 789631, 7951845, 2568755, 2903830, 1202277,
  3076954, 2303851, 593327, 869061, 1850804, 572038, 2181968, 5517745, 2165756,
  2846221, 1868498, 1612734, 3147892, 1158266,
]);
function matches(query, hit) {
  if (rejected.has(hit.id)) return false;
  const tags = hit.tags.toLowerCase();
  if (avoid.test(tags)) return false;
  const rule = wanted.find(([test]) => test.test(query));
  const noun = rule?.[1] ?? new RegExp(query.split(" ").at(-1));
  return noun.test(tags);
}

const results = new Map();
for (const query of new Set(specs.map(spec => spec[1]))) results.set(query, (await search(query)).filter(hit => matches(query, hit)));

await rm(imageDir, { recursive: true, force: true });
await mkdir(imageDir, { recursive: true });
const used = new Set();
const listings = [];
const start = 1794100000000;
for (const [index, [category, query, title, price, dimensions, description]] of specs.entries()) {
  const hit = results.get(query).find(candidate => !used.has(candidate.id));
  if (!hit) throw new Error(`No unused Pixabay photo left for "${query}".`);
  used.add(hit.id);
  const image = await fetch(hit.webformatURL);
  if (!image.ok) throw new Error(`Download for "${query}" failed: HTTP ${image.status}`);
  const file = `pixabay-${hit.id}.jpg`;
  await writeFile(path.join(imageDir, file), Buffer.from(await image.arrayBuffer()));
  listings.push({
    id: `pixabay-${String(index + 1).padStart(2, "0")}`,
    ownerId: `sample-seller-${(index % names.length) + 1}`, ownerName: names[index % names.length],
    title, description, price, category,
    condition: conditions[(index * 7) % 3], area: areas[(index * 3) % areas.length], dimensions,
    imageUrls: [`/images/listings/${file}`],
    status: "available", hidden: false, reportCount: 0,
    createdAt: start - index * 5_400_000,
    photoCredit: { source: "Pixabay", user: hit.user, pageURL: hit.pageURL },
  });
  process.stdout.write(".");
}
await writeFile(outFile, JSON.stringify(listings, null, 2) + "\n");
console.log(`\nWrote ${listings.length} listings to ${path.relative(root, outFile)} and photos to ${path.relative(root, imageDir)}.`);
