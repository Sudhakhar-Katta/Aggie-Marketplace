import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { ref, uploadBytes, getBytes, deleteObject } from "firebase/storage";

let env;
const projectId = "demo-aggie-furniture-plus";
const student = uid => env.authenticatedContext(uid, { email: `${uid}@ucdavis.edu`, email_verified: true });
const listing = { ownerId: "seller", ownerName: "Seller", title: "Solid wood study desk", description: "A sturdy desk with plenty of room for studying.", price: 25, category: "Desks & tables", condition: "Good", area: "Central Davis", dimensions: "40 × 20 × 30 in", imageUrls: ["/photo.jpg"], status: "available", createdAt: 1 };
const conversation = { listingId: "desk", listingTitle: listing.title, buyerId: "buyer", sellerId: "seller", participantIds: ["buyer", "seller"], buyerName: "Buyer", sellerName: "Seller", requestStatus: "none", createdAt: 1 };
before(async () => {
  env = await initializeTestEnvironment({ projectId,
    firestore: { host: "127.0.0.1", port: 8080, rules: await readFile("firestore.rules", "utf8") },
    storage: { host: "127.0.0.1", port: 9199, rules: await readFile("storage.rules", "utf8") },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => { await setDoc(doc(context.firestore(), "listings/desk"), listing); });
});
after(async () => { await env?.cleanup(); });
test("anonymous, unverified and non-university accounts cannot browse", async () => {
  for (const context of [env.unauthenticatedContext(), env.authenticatedContext("unverified", { email: "student@ucdavis.edu", email_verified: false }), env.authenticatedContext("outsider", { email: "student@other.edu", email_verified: true }), env.authenticatedContext("spoof", { email: "student@ucdavis.edu.evil.com", email_verified: true })]) {
    await assertFails(getDocs(collection(context.firestore(), "listings")));
  }
  await assertSucceeds(getDocs(collection(student("buyer").firestore(), "listings")));
});
test("only the owner can create and edit valid listings; ownership is immutable", async () => {
  const seller = student("seller").firestore(); const buyer = student("buyer").firestore();
  await assertSucceeds(setDoc(doc(seller, "listings/new"), listing));
  await assertFails(setDoc(doc(buyer, "listings/spoof"), listing));
  await assertFails(updateDoc(doc(buyer, "listings/desk"), { price: 0 }));
  await assertSucceeds(updateDoc(doc(seller, "listings/desk"), { price: 20 }));
  await assertFails(updateDoc(doc(seller, "listings/desk"), { ownerId: "buyer" }));
  await assertFails(updateDoc(doc(seller, "listings/desk"), { area: "123 private address" }));
  await assertFails(updateDoc(doc(seller, "listings/desk"), { privateEmail: "leak@ucdavis.edu" }));
});
test("saved items and block lists remain private", async () => {
  const buyer = student("buyer").firestore(); const stranger = student("stranger").firestore();
  await assertSucceeds(setDoc(doc(buyer, "users/buyer/saved/desk"), { createdAt: 1 }));
  await assertFails(getDocs(collection(stranger, "users/buyer/saved")));
  await assertFails(setDoc(doc(stranger, "users/buyer/blocks/seller"), { createdAt: 1 }));
});
test("preference models and event snapshots are private and cannot be forged", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'userPreferences/buyer'), { weights: [0], interactionCount: 0 });
    await setDoc(doc(context.firestore(), 'userPreferences/buyer/events/one'), { choice: 'skip' });
  });
  const buyer = student('buyer').firestore(), stranger = student('stranger').firestore();
  await assertSucceeds(getDoc(doc(buyer, 'userPreferences/buyer')));
  await assertSucceeds(getDoc(doc(buyer, 'userPreferences/buyer/events/one')));
  await assertFails(getDoc(doc(stranger, 'userPreferences/buyer')));
  await assertFails(getDocs(collection(stranger, 'userPreferences/buyer/events')));
  await assertFails(setDoc(doc(buyer, 'userPreferences/buyer'), { weights: [999] }));
  await assertFails(setDoc(doc(buyer, 'userPreferences/buyer/events/forged'), { choice: 'selectedA' }));
});
test("conversation creation binds seller and participants to the listing", async () => {
  const buyer = student("buyer").firestore();
  await assertSucceeds(getDoc(doc(buyer, "conversations/desk_buyer")));
  await assertSucceeds(setDoc(doc(buyer, "conversations/desk_buyer"), conversation));
  await assertFails(setDoc(doc(buyer, "conversations/fake_buyer"), { ...conversation, sellerId: "stranger", participantIds: ["buyer", "stranger"] }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { participantIds: ["buyer", "stranger"] }));
});
test("messages are participant-only and cannot forge the sender", async () => {
  const buyer = student("buyer").firestore(); const stranger = student("stranger").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  await assertSucceeds(setDoc(doc(buyer, "conversations/desk_buyer/messages/hello"), { senderId: "buyer", text: "Hello!", createdAt: 1 }));
  await assertFails(setDoc(doc(buyer, "conversations/desk_buyer/messages/spoof"), { senderId: "seller", text: "A forged message", createdAt: 1 }));
  await assertFails(getDoc(doc(stranger, "conversations/desk_buyer")));
  await assertFails(getDocs(collection(stranger, "conversations/desk_buyer/messages")));
  await assertSucceeds(getDocs(query(collection(buyer, "conversations"), where("participantIds", "array-contains", "buyer"))));
});
test("blocking either direction prevents new messages and requests", async () => {
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  await setDoc(doc(seller, "users/seller/blocks/buyer"), { createdAt: 1 });
  await assertFails(setDoc(doc(buyer, "conversations/desk_buyer/messages/hello"), { senderId: "buyer", text: "Hello!", createdAt: 1 }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { requestStatus: "pending" }));
});
test("purchase acceptance and completion must atomically reserve and sell the matching listing", async () => {
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  await updateDoc(doc(buyer, "conversations/desk_buyer"), { requestStatus: "pending" });
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { requestStatus: "accepted" }));
  await assertFails(updateDoc(doc(seller, "conversations/desk_buyer"), { requestStatus: "accepted" }));
  const accept = writeBatch(seller);
  accept.update(doc(seller, "conversations/desk_buyer"), { requestStatus: "accepted" });
  accept.update(doc(seller, "listings/desk"), { status: "reserved", acceptedConversationId: "desk_buyer" });
  await assertSucceeds(accept.commit());
  await assertFails(updateDoc(doc(seller, "listings/desk"), { status: "available" }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { requestStatus: "completed" }));
  const complete = writeBatch(buyer);
  complete.update(doc(buyer, "conversations/desk_buyer"), { requestStatus: "completed" });
  complete.update(doc(buyer, "listings/desk"), { status: "sold" });
  await assertSucceeds(complete.commit());
});
test("reports are write-only for students and cannot spoof the reporter", async () => {
  const buyer = student("buyer").firestore();
  const report = { reporterId: "buyer", listingId: "desk", reason: "This listing needs moderator review.", createdAt: 1, status: "open" };
  await assertSucceeds(setDoc(doc(buyer, "reports/report"), report));
  await assertFails(getDocs(collection(buyer, "reports")));
  await assertFails(setDoc(doc(buyer, "reports/spoof"), { ...report, reporterId: "seller" }));
});
test("photo uploads enforce verified ownership, size and content type", async () => {
  const seller = student("seller").storage(); const buyer = student("buyer").storage();
  const image = new Uint8Array([137, 80, 78, 71]);
  const target = ref(seller, "listings/seller/desk/photo");
  await assertSucceeds(uploadBytes(target, image, { contentType: "image/png" }));
  await assertSucceeds(getBytes(ref(buyer, "listings/seller/desk/photo")));
  await assertFails(uploadBytes(ref(buyer, "listings/seller/desk/forged"), image, { contentType: "image/png" }));
  await assertFails(uploadBytes(ref(seller, "listings/seller/desk/file"), image, { contentType: "text/html" }));
  await assertFails(uploadBytes(ref(seller, "listings/seller/desk/big"), new Uint8Array(5 * 1024 * 1024 + 1), { contentType: "image/png" }));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), "listings/seller/desk/photo")));
  await assertFails(deleteObject(ref(buyer, "listings/seller/desk/photo")));
});
