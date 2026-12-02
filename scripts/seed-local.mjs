// Seeds the LOCAL Firestore emulator with clearly fictional furniture listings owned by two seed accounts.
// UC Davis Google is the only way to sign in, so the seed accounts have no email or password: to act as one,
// use the emulator test sign-in on /login or /welcome with its account ID (seed-seller-a or seed-seller-b).
// Refuses to run unless FIRESTORE_EMULATOR_HOST is set and the project id starts with "demo-",
// so sample data can never be written to the real aggie-furniture-plus project.
//
//   PowerShell (while `npm run dev:local` is running, in a second terminal):
//     $env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"; $env:FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099"; npm run seed:local
import { readFile } from "node:fs/promises";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { seedProjectId, seedTargetError } from "./lib/env.mjs";

const problem = seedTargetError(process.env);
if (problem) { console.error(`seed:local refused: ${problem}`); process.exit(1); }
const projectId = seedProjectId(process.env);

const sellers = [
  { uid: "seed-seller-a", displayName: "Sample Seller A" },
  { uid: "seed-seller-b", displayName: "Sample Seller B" },
];

const areas = ["Central Davis", "North Davis", "South Davis", "West Davis", "On campus"];
const conditions = ["Like new", "Good", "Fair"];
// Five categories × ≥4 listings, reusing the images in public/images.
const catalog = [
  ["Seating", "sofa", ["Sample two-seat sofa", "Sample sectional corner piece", "Sample futon couch"]],
  ["Seating", "chair", ["Sample reading armchair", "Sample desk chair"]],
  ["Desks & tables", "desk", ["Sample writing desk", "Sample standing desk", "Sample corner desk"]],
  ["Desks & tables", "table", ["Sample round dining table", "Sample coffee table"]],
  ["Beds", "bed", ["Sample twin bed frame", "Sample full bed frame", "Sample loft bed", "Sample daybed frame", "Sample bunk bed frame"]],
  ["Storage", "nightstand", ["Sample nightstand", "Sample two-drawer dresser"]],
  ["Storage", "shelf", ["Sample bookshelf", "Sample cube organizer", "Sample shoe rack"]],
  ["Lighting", "lamp", ["Sample floor lamp", "Sample desk lamp", "Sample reading lamp", "Sample string-light set"]],
];
const items = catalog.flatMap(([category, photo, titles]) => titles.map(title => ({ category, photo, title })));
if (items.length !== 24) throw new Error(`Expected 24 seed listings, got ${items.length}.`);

const app = initializeApp({ projectId });
const db = getFirestore(app);

if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  const auth = getAuth(app);
  for (const seller of sellers) {
    try { await auth.createUser(seller); }
    catch (error) { if (error?.code !== "auth/uid-already-exists") throw error; }
  }
  console.log("Seed accounts ready in the Auth emulator. Sign in as one with the emulator test sign-in: seed-seller-a or seed-seller-b.");
} else console.log("FIREBASE_AUTH_EMULATOR_HOST not set: listings are seeded without creating sign-in accounts.");

const now = Date.now();
const batch = db.batch();
items.forEach((item, index) => {
  const seller = sellers[index % 2];
  const id = `seed-${String(index + 1).padStart(2, "0")}`;
  batch.set(db.doc(`listings/${id}`), {
    ownerId: seller.uid, ownerName: seller.displayName,
    title: item.title,
    description: `Fictional sample listing for local testing only. ${item.title.replace(/^Sample /, "A ")} in ${conditions[index % 3].toLowerCase()} condition.`,
    price: [0, 10, 15, 20, 25, 35, 40, 50, 60, 75, 90, 120][index % 12],
    category: item.category, condition: conditions[index % 3], area: areas[index % areas.length],
    dimensions: "Approx. 30 W × 20 D × 30 H in", imageUrls: [`/images/${item.photo}.png`],
    status: "available", hidden: false, reportCount: 0, createdAt: now - index * 3_600_000,
  });
});
// Plus the 60 Pixabay-photo listings from `npm run fetch:pixabay` (photos are served from public/images/listings).
const pixabay = JSON.parse(await readFile(new URL("../src/lib/pixabay-listings.json", import.meta.url), "utf8"));
pixabay.forEach(({ photoCredit: _credit, id, ...item }, index) => {
  const seller = sellers[index % 2];
  batch.set(db.doc(`listings/seed-${id}`), {
    ...item, ownerId: seller.uid, ownerName: seller.displayName, createdAt: now - (items.length + index) * 3_600_000,
  });
});
await batch.commit();
console.log(`Seeded ${items.length + pixabay.length} fictional listings into the ${projectId} emulator.`);
process.exit(0);
