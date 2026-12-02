import type { Listing } from "./domain";
import pixabay from "./pixabay-listings.json" with { type: "json" };

// Fictional fixtures. These are never uploaded or mixed into the live marketplace.
const products = [
  { title: "A little room to unwind", name: "Compact linen loveseat", category: "Seating", price: 85, condition: "Good", area: "Central Davis", dimensions: '58 W × 32 D × 31 H in', photo: "sofa", description: "A comfortable, apartment-sized loveseat in a warm neutral fabric. Clean, from a smoke-free home. A great fit for a first apartment or a cozy study corner." },
  { name: "Solid wood study desk", category: "Desks & tables", price: 45, condition: "Good", area: "North Davis", dimensions: '42 W × 22 D × 29 H in', photo: "desk", description: "Simple wooden desk with plenty of room for your laptop and notes. A few small marks from everyday use. Legs can be removed for easier pickup." },
  { name: "Everyday reading chair", category: "Seating", price: 25, condition: "Like new", area: "West Davis", dimensions: '28 W × 30 D × 33 H in', photo: "chair", description: "A comfortable accent chair with wood legs. Lightly used and ready for a new reading nook. Please bring a vehicle that can fit the dimensions listed." },
  { name: "Bedside table, natural oak", category: "Storage", price: 20, condition: "Good", area: "South Davis", dimensions: '18 W × 16 D × 22 H in', photo: "nightstand", description: "A small oak-finish bedside table with a drawer for your essentials. Sturdy and easy to carry. The top has a small cosmetic mark." },
  { name: "Warm glow floor lamp", category: "Lighting", price: 15, condition: "Good", area: "Central Davis", dimensions: '60 H × 14 W in', photo: "lamp", description: "A simple floor lamp with a fabric shade for soft evening light. Works well and includes the current bulb. Perfect next to a desk or sofa." },
  { name: "Room for one more", category: "Desks & tables", price: 50, condition: "Good", area: "On campus", dimensions: '36 diameter × 29 H in', photo: "table", description: "Round dining table that comfortably seats two to four. A compact option for apartment meals and shared study sessions. Chairs are not included." },
  { name: "Open shelf bookcase", category: "Storage", price: 0, condition: "Fair", area: "North Davis", dimensions: '28 W × 12 D × 56 H in', photo: "shelf", description: "A useful open bookcase, free to a new home. Some visible wear along the edges but still functional. Please plan to transport it upright or disassembled." },
  { name: "Simple twin bed frame", category: "Beds", price: 40, condition: "Good", area: "West Davis", dimensions: '41 W × 78 L × 14 H in', photo: "bed", description: "Minimal wood twin bed frame. Disassembles for transport and includes the assembly hardware. Frame only; mattress and bedding are not included." },
] as const;
export const sampleListings: Listing[] = products.map((item, index) => ({
  id: `sample-${index + 1}`, ownerId: `sample-seller-${index + 1}`, ownerName: ["Alex", "Jordan", "Sam", "Taylor"][index % 4],
  title: item.name, description: item.description, category: item.category, price: item.price, condition: item.condition,
  area: item.area, dimensions: item.dimensions, imageUrls: [`/images/${item.photo}.png`], status: "available", hidden: false, reportCount: 0, createdAt: 1794200000000 - index * 3600000,
}));

// 60 more fictional listings with Pixabay photos (downloaded to public/images/listings by `npm run fetch:pixabay`).
type PixabayListing = Omit<Listing, "category" | "condition" | "status"> & { category: string; condition: string; status: string; photoCredit?: unknown };
const pixabayListings: Listing[] = (pixabay as PixabayListing[]).map(({ photoCredit: _credit, ...item }) => item as Listing);
/** Everything preview mode starts with: the 8 fixtures above plus the Pixabay set. */
export const previewListings: Listing[] = [...sampleListings, ...pixabayListings];
