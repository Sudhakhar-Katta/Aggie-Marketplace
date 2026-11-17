import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { ref, uploadBytes, getBytes, deleteObject } from "firebase/storage";
import { commitPurchaseAction } from "../src/lib/purchase-confirmation.ts";

let env;
const projectId = "demo-aggie-furniture-plus";
const student = uid => env.authenticatedContext(uid, { email: `${uid}@ucdavis.edu`, email_verified: true });
const listing = { ownerId: "seller", ownerName: "Seller", title: "Solid wood study desk", description: "A sturdy desk with plenty of room for studying.", price: 25, category: "Desks & tables", condition: "Good", area: "Central Davis", dimensions: "40 × 20 × 30 in", imageUrls: ["/photo.jpg"], status: "available", createdAt: 1 };
const conversation = { listingId: "desk", listingTitle: listing.title, buyerId: "buyer", sellerId: "seller", participantIds: ["buyer", "seller"], buyerName: "Buyer", sellerName: "Seller", requestStatus: "none", createdAt: 1 };
async function seedAccepted(extra = {}) {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "listings/desk"), { ...listing, status: "reserved", acceptedConversationId: "desk_buyer" });
    await setDoc(doc(context.firestore(), "conversations/desk_buyer"), { ...conversation, requestStatus: "accepted", ...extra });
  });
}
function confirmExchange(db, role) {
  return commitPurchaseAction(db, role, "desk_buyer", { type: "confirm" });
}
async function reportMeetup(db) {
  await updateDoc(doc(db, "conversations/desk_buyer"), { failedMeetup: {
    reason: "no-show", reportedAt: serverTimestamp(), reportedBy: "buyer",
    buyerResolution: null, sellerResolution: null, resolution: null, resolvedAt: null,
  } });
}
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
  await assertFails(complete.commit()); // The previous buyer-only completion path is closed.
  await assertSucceeds(updateDoc(doc(buyer, "conversations/desk_buyer"), { buyerConfirmedAt: serverTimestamp() }));
  assert.equal((await getDoc(doc(buyer, "listings/desk"))).data().status, "reserved");
  await assertFails(updateDoc(doc(seller, "conversations/desk_buyer"), { sellerConfirmedAt: serverTimestamp(), requestStatus: "completed", completedAt: serverTimestamp(), completedBy: "seller" }));
  await assertSucceeds(confirmExchange(seller, "seller"));
});
test("seller may confirm first and the buyer completes atomically", async () => {
  await seedAccepted();
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await assertSucceeds(confirmExchange(seller, "seller"));
  assert.equal((await getDoc(doc(seller, "listings/desk"))).data().status, "reserved");
  await assertSucceeds(confirmExchange(buyer, "buyer"));
  const completed = (await getDoc(doc(buyer, "conversations/desk_buyer"))).data();
  assert.equal(completed.completedBy, "buyer"); assert.ok(completed.completedAt instanceof Timestamp);
});
test("simultaneous confirmations complete atomically", async () => {
  await seedAccepted();
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await Promise.all([assertSucceeds(confirmExchange(buyer, "buyer")), assertSucceeds(confirmExchange(seller, "seller"))]);
  const completed = (await getDoc(doc(buyer, "conversations/desk_buyer"))).data();
  assert.equal(completed.requestStatus, "completed");
  assert.ok(completed.buyerConfirmedAt instanceof Timestamp); assert.ok(completed.sellerConfirmedAt instanceof Timestamp);
  assert.equal((await getDoc(doc(buyer, "listings/desk"))).data().status, "sold");
});
test("confirmation identity, timestamp, immutable evidence and completion metadata cannot be forged", async () => {
  await seedAccepted();
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  const target = doc(buyer, "conversations/desk_buyer");
  await assertFails(updateDoc(target, { sellerConfirmedAt: serverTimestamp() }));
  await assertFails(updateDoc(target, { buyerConfirmedAt: Timestamp.fromMillis(1) }));
  await assertFails(updateDoc(target, { buyerConfirmedAt: serverTimestamp(), completedAt: serverTimestamp() }));
  const forged = writeBatch(buyer);
  forged.update(target, { buyerConfirmedAt: serverTimestamp(), sellerConfirmedAt: serverTimestamp(), requestStatus: "completed", completedAt: serverTimestamp(), completedBy: "buyer" });
  forged.update(doc(buyer, "listings/desk"), { status: "sold" });
  await assertFails(forged.commit());
  await assertSucceeds(confirmExchange(buyer, "buyer"));
  await assertFails(updateDoc(target, { buyerConfirmedAt: serverTimestamp() }));
  await assertFails(updateDoc(target, { buyerConfirmedAt: null }));
  const wrongActor = writeBatch(seller);
  wrongActor.update(doc(seller, "conversations/desk_buyer"), { sellerConfirmedAt: serverTimestamp(), requestStatus: "completed", completedAt: serverTimestamp(), completedBy: "buyer" });
  wrongActor.update(doc(seller, "listings/desk"), { status: "sold" });
  await assertFails(wrongActor.commit());
});
test("new conversations cannot prepopulate purchase confirmations", async () => {
  const buyer = student("buyer").firestore();
  await assertFails(setDoc(doc(buyer, "conversations/desk_buyer"), { ...conversation, buyerConfirmedAt: serverTimestamp() }));
});
test("failed meetups pause confirmations and resolution requires each participant's own vote", async () => {
  await seedAccepted();
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await assertSucceeds(reportMeetup(buyer));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { buyerConfirmedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { "failedMeetup.sellerResolution": "resume" }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { "failedMeetup.reason": "other" }));
  await assertSucceeds(updateDoc(doc(buyer, "conversations/desk_buyer"), { "failedMeetup.buyerResolution": "resume" }));
  await assertFails(updateDoc(doc(seller, "conversations/desk_buyer"), { "failedMeetup.sellerResolution": "resume" })); // Must also close the issue.
  await assertSucceeds(updateDoc(doc(seller, "conversations/desk_buyer"), {
    "failedMeetup.sellerResolution": "resume", "failedMeetup.resolution": "resume", "failedMeetup.resolvedAt": serverTimestamp(),
  }));
  await assertSucceeds(confirmExchange(buyer, "buyer"));
});
test("failed meetup cancellation must be mutual and atomically release the accepted reservation", async () => {
  await seedAccepted();
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await reportMeetup(buyer);
  await assertFails(updateDoc(doc(seller, "listings/desk"), { status: "available", acceptedConversationId: deleteField() }));
  await assertSucceeds(updateDoc(doc(buyer, "conversations/desk_buyer"), { "failedMeetup.buyerResolution": "cancel" }));
  const cancellation = { "failedMeetup.sellerResolution": "cancel", "failedMeetup.resolution": "cancel", "failedMeetup.resolvedAt": serverTimestamp(),
    requestStatus: "cancelled", cancelledAt: serverTimestamp(), cancelledBy: "seller" };
  await assertFails(updateDoc(doc(seller, "conversations/desk_buyer"), cancellation));
  const cancel = writeBatch(seller);
  cancel.update(doc(seller, "conversations/desk_buyer"), cancellation);
  cancel.update(doc(seller, "listings/desk"), { status: "available", acceptedConversationId: deleteField() });
  await assertSucceeds(cancel.commit());
  const reopened = (await getDoc(doc(buyer, "listings/desk"))).data();
  assert.equal(reopened.status, "available"); assert.equal(reopened.acceptedConversationId, undefined);
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { buyerConfirmedAt: serverTimestamp() }));
});
test("a failed meetup cannot erase a confirmation or cancel a partially confirmed exchange", async () => {
  await seedAccepted();
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await confirmExchange(buyer, "buyer");
  await reportMeetup(buyer);
  await assertFails(updateDoc(doc(seller, "conversations/desk_buyer"), { "failedMeetup.sellerResolution": "cancel" }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { buyerConfirmedAt: deleteField() }));
  await assertFails(updateDoc(doc(seller, "listings/desk"), { status: "sold" }));
});
test("blocking either direction also prevents accepted exchange confirmation", async () => {
  await seedAccepted();
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await setDoc(doc(seller, "users/seller/blocks/buyer"), { createdAt: 1 });
  await assertFails(confirmExchange(buyer, "buyer"));
  await assertFails(confirmExchange(seller, "seller"));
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
