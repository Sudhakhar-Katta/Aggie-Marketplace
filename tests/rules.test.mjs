import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, increment, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { ref, uploadBytes, getBytes, getDownloadURL, listAll, deleteObject } from "firebase/storage";
import { commitPurchaseAction } from "../src/lib/purchase-confirmation.ts";
import { hasUcDavisAccess } from "../src/lib/access.ts";

let env;
const projectId = "demo-aggie-furniture-plus";
// A sign-in made by /api/auth/google: a custom token whose developer claims carry ucdavis: true.
const markedToken = { firebase: { sign_in_provider: "custom", identities: {} }, ucdavis: true };
const student = uid => env.authenticatedContext(uid, markedToken);
// `emulators:exec` sets these; the defaults match firebase.json.
const hostPort = (value, port) => { const [host, p] = (value || `127.0.0.1:${port}`).split(":"); return { host, port: Number(p) }; };
// A photo link as getDownloadURL returns it for a file in this seller's own folder.
const photoUrl = (uid, { origin = "https://firebasestorage.googleapis.com", bucket = "aggie-furniture-plus.firebasestorage.app", id = crypto.randomUUID() } = {}) =>
  `${origin}/v0/b/${bucket}/o/listings%2F${uid}%2Fdesk%2F${id}?alt=media&token=${crypto.randomUUID()}`;
const listing = { ownerId: "seller", ownerName: "Seller", title: "Solid wood study desk", description: "A sturdy desk with plenty of room for studying.", price: 25, category: "Desks & tables", condition: "Good", area: "Central Davis", dimensions: "40 × 20 × 30 in", imageUrls: [photoUrl("seller")], status: "available", createdAt: 1, hidden: false, reportCount: 0 };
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
    firestore: { ...hostPort(process.env.FIRESTORE_EMULATOR_HOST, 8080), rules: await readFile("firestore.rules", "utf8") },
    storage: { ...hostPort(process.env.FIREBASE_STORAGE_EMULATOR_HOST, 9199), rules: await readFile("storage.rules", "utf8") },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => { await setDoc(doc(context.firestore(), "listings/desk"), listing); });
});
after(async () => { await env?.cleanup(); });
const png = new Uint8Array([137, 80, 78, 71]);
const providers = (provider) => ({ sign_in_provider: provider, identities: {} });
// Every way a sign-in could look. Only the first passes: a custom-token sign-in from our server with the boolean mark.
const tokenCases = [
  ["custom token with ucdavis: true (our server)", markedToken, true],
  ["custom token without the mark", { firebase: providers("custom") }, false],
  ["custom token with ucdavis: false", { firebase: providers("custom"), ucdavis: false }, false],
  ['custom token with ucdavis: "true" (text)', { firebase: providers("custom"), ucdavis: "true" }, false],
  ["custom token with ucdavis: 1", { firebase: providers("custom"), ucdavis: 1 }, false],
  ["custom token with another mark value", { firebase: providers("custom"), ucdavis: "rotated-value" }, false],
  // A permanent ucdavis claim set on an account shows up in every later sign-in, including password and Google ones.
  ["password sign-in with a permanent ucdavis claim", { firebase: providers("password"), ucdavis: true, email: "student@ucdavis.edu", email_verified: true }, false],
  ["Google sign-in with a permanent ucdavis claim", { firebase: providers("google.com"), ucdavis: true, email: "student@ucdavis.edu", email_verified: true }, false],
  ["anonymous sign-in with a permanent ucdavis claim", { firebase: providers("anonymous"), ucdavis: true }, false],
  ["phone sign-in with a permanent ucdavis claim", { firebase: providers("phone"), ucdavis: true }, false],
  ["passkey/OIDC-style sign-in with the mark", { firebase: providers("oidc.example"), ucdavis: true }, false],
  // Version 1's attack: the attacker's old password session on an address the student later confirmed. Today's rules let this in.
  ["old password session with a verified @ucdavis.edu email", { firebase: providers("password"), email: "student@ucdavis.edu", email_verified: true }, false],
  ["Google sign-in with a verified @ucdavis.edu email", { firebase: providers("google.com"), email: "student@ucdavis.edu", email_verified: true }, false],
  ["token with no firebase section but the mark", { firebase: undefined, ucdavis: true }, false],
  ["token with firebase: null but the mark", { firebase: null, ucdavis: true }, false],
];

test("only our server's marked custom-token sign-ins can use Firestore and Storage", async () => {
  await env.withSecurityRulesDisabled(async context => { await uploadBytes(ref(context.storage(), "listings/seller/desk/photo"), png, { contentType: "image/png" }); });
  const anonymous = env.unauthenticatedContext();
  await assertFails(getDocs(query(collection(anonymous.firestore(), "listings"), where("hidden", "==", false))));
  await assertFails(getBytes(ref(anonymous.storage(), "listings/seller/desk/photo")));
  for (const [label, token, allowed] of tokenCases) {
    const uid = `u${tokenCases.findIndex(row => row[0] === label)}`;
    const context = env.authenticatedContext(uid, token);
    const check = allowed ? assertSucceeds : assertFails;
    await check(getDocs(query(collection(context.firestore(), "listings"), where("hidden", "==", false)))).catch(error => { throw new Error(`${label} (Firestore read): ${error.message}`); });
    await check(setDoc(doc(context.firestore(), `users/${uid}/saved/desk`), { createdAt: 1 })).catch(error => { throw new Error(`${label} (Firestore write): ${error.message}`); });
    await check(getBytes(ref(context.storage(), "listings/seller/desk/photo"))).catch(error => { throw new Error(`${label} (Storage read): ${error.message}`); });
    await check(uploadBytes(ref(context.storage(), `listings/${uid}/desk/photo`), png, { contentType: "image/png" })).catch(error => { throw new Error(`${label} (Storage upload): ${error.message}`); });
  }
});

test("the shared TypeScript check gives the same answer as the rules for every token", async () => {
  for (const [label, token, allowed] of tokenCases) {
    // The rules saw the token above as JSON, so compare against the same JSON shape.
    assert.equal(hasUcDavisAccess(JSON.parse(JSON.stringify(token))), allowed, label);
  }
  assert.equal(hasUcDavisAccess(null), false);
  assert.equal(hasUcDavisAccess(undefined), false);
});

test("launch emails, invites and usage counts are server-only", async () => {
  await env.withSecurityRulesDisabled(async context => { await setDoc(doc(context.firestore(), "admins/moderator"), { createdAt: 1 }); });
  for (const name of ["launchSignups", "launchSignupLimits", "inviteCodes", "earlyAccess", "earlyAccessAttempts", "aiUsage", "priceUsage", "anythingElse"]) {
    await env.withSecurityRulesDisabled(async context => { await setDoc(doc(context.firestore(), name, "buyer"), { email: "buyer@ucdavis.edu" }); });
    for (const db of [student("buyer").firestore(), student("moderator").firestore(), env.unauthenticatedContext().firestore()]) {
      await assertFails(getDoc(doc(db, name, "buyer")));
      await assertFails(getDocs(collection(db, name)));
      await assertFails(setDoc(doc(db, name, "buyer"), { email: "x@ucdavis.edu" }));
    }
  }
});
test("lookup records (googleAccounts) can't be read or written by anyone but the server", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "googleAccounts/1234567890"), { uid: "buyer", email: "buyer@ucdavis.edu", createdAt: 1 });
    await setDoc(doc(context.firestore(), "admins/moderator"), { createdAt: 1 });
  });
  for (const uid of ["buyer", "moderator", "stranger"]) {
    const db = student(uid).firestore();
    await assertFails(getDoc(doc(db, "googleAccounts/1234567890")));
    await assertFails(getDocs(collection(db, "googleAccounts")));
    await assertFails(getDocs(query(collection(db, "googleAccounts"), where("uid", "==", uid))));
    await assertFails(setDoc(doc(db, "googleAccounts/1234567890"), { uid, email: `${uid}@ucdavis.edu`, createdAt: 2 }));
    await assertFails(setDoc(doc(db, "googleAccounts/999"), { uid, email: `${uid}@ucdavis.edu`, createdAt: 2 }));
    await assertFails(updateDoc(doc(db, "googleAccounts/1234567890"), { uid }));
  }
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "googleAccounts/1234567890")));
  // A password session with a permanent claim can't touch them either.
  const permanent = env.authenticatedContext("buyer", { firebase: providers("password"), ucdavis: true });
  await assertFails(getDoc(doc(permanent.firestore(), "googleAccounts/1234567890")));
});

test("moderator access needs the marked sign-in too, even with an admins record", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "admins/moderator"), { createdAt: 1 });
    await setDoc(doc(context.firestore(), "reports/desk_buyer"), { listingId: "desk", reporterId: "buyer", reason: "Looks unsafe", status: "open", createdAt: 1 });
    await setDoc(doc(context.firestore(), "trustScores/buyer"), { score: 10, band: "review" });
  });
  await assertSucceeds(getDoc(doc(student("moderator").firestore(), "trustScores/buyer")));
  // A rollback risk the plan calls out: a password added to a moderator's account must never get moderator access.
  for (const provider of ["password", "google.com"]) {
    const db = env.authenticatedContext("moderator", { firebase: providers(provider), ucdavis: true, email: "mod@ucdavis.edu", email_verified: true }).firestore();
    await assertFails(getDoc(doc(db, "trustScores/buyer")));
    await assertFails(getDocs(query(collection(db, "reports"), where("status", "==", "open"))));
    await assertFails(getDoc(doc(db, "admins/moderator")));
  }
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
test("students can't give themselves another role, a verified mark, or someone else's listing", async () => {
  const seller = student("seller").firestore(); const buyer = student("buyer").firestore();
  for (const extra of [{ isAdmin: true }, { verified: true }, { role: "admin" }]) {
    await assertFails(setDoc(doc(seller, "listings/new"), { ...listing, ...extra }));
    await assertFails(updateDoc(doc(seller, "listings/desk"), extra));
    await assertFails(setDoc(doc(seller, "users/seller"), extra));
  }
  for (const change of [{ ownerId: "buyer" }, { ownerName: "Someone else" }, { hidden: true }, { reportCount: 5 }, { createdAt: 9 }]) await assertFails(updateDoc(doc(seller, "listings/desk"), change));
  await assertFails(updateDoc(doc(buyer, "listings/desk"), { ownerId: "buyer" }));
  await assertFails(deleteDoc(doc(buyer, "listings/desk")));
  await assertFails(setDoc(doc(buyer, "admins/buyer"), { createdAt: 1 }));
  await assertFails(setDoc(doc(buyer, "users/seller"), { intent: "both" }));
  await assertFails(getDoc(doc(buyer, "users/seller")));
});
test("listing photos must be the seller's own uploads", async () => {
  const seller = student("seller").firestore();
  const save = imageUrls => setDoc(doc(seller, "listings/new"), { ...listing, imageUrls });
  const own = photoUrl("seller");
  await assertSucceeds(save([own]));
  await assertSucceeds(save([1, 2, 3, 4].map(() => photoUrl("seller"))));
  const bad = [
    "https://tracker.example/pixel.png", "/images/desk.png", "javascript:alert(1)", "data:image/png;base64,AAAA",
    photoUrl("buyer"), photoUrl("sellerx"), photoUrl("seller", { bucket: "someone-else.firebasestorage.app" }), photoUrl("seller", { origin: "https://firebasestorage.googleapis.com.evil.example" }),
    photoUrl("seller", { origin: "http://firebasestorage.googleapis.com" }), `https://evil.example/?${own}`, `${own}#x`, `${own}\nhttps://evil.example`,
  ];
  for (const url of bad) {
    await assertFails(setDoc(doc(seller, "listings/bad"), { ...listing, imageUrls: [url] }));
    for (const imageUrls of [[own, url], [own, own, url], [own, own, own, url]]) await assertFails(updateDoc(doc(seller, "listings/desk"), { imageUrls }));
  }
  await assertSucceeds(updateDoc(doc(seller, "listings/desk"), { imageUrls: [own, photoUrl("seller")] }));
  // Demo listings use the site's own pictures. Their other fields can still be edited.
  await seedListing({ ...listing, imageUrls: ["/images/desk.png"] });
  await assertSucceeds(setDoc(doc(seller, "listings/desk"), { ...listing, imageUrls: ["/images/desk.png"], price: 5 }));
});
test("a photo uploaded the way the app does it can be used in a listing", async () => {
  const seller = student("seller");
  const image = ref(seller.storage(), `listings/seller/uploaded/${crypto.randomUUID()}`);
  await uploadBytes(image, png, { contentType: "image/jpeg" });
  // The emulator's own link, with only the address and bucket swapped for the ones the app uses (tests may run on other ports).
  const link = new URL(await getDownloadURL(image));
  const path = link.href.slice(link.href.indexOf("/o/"));
  for (const base of ["https://firebasestorage.googleapis.com/v0/b/aggie-furniture-plus.firebasestorage.app", "http://127.0.0.1:9199/v0/b/demo-aggie-furniture-plus.appspot.com"]) {
    await assertSucceeds(setDoc(doc(seller.firestore(), "listings", crypto.randomUUID()), { ...listing, imageUrls: [base + path] }));
  }
});
const seedListing = data => env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), "listings/desk"), data));
const flagged = { ...listing, conditionSource: "ai-estimate" };
test("sellers can add, change or remove the AI condition flag while a listing is available", async () => {
  const db = student("seller").firestore();
  await assertSucceeds(setDoc(doc(db, "listings/flagged"), flagged));
  for (const conditionSource of ["seller", "", null, true]) await assertFails(setDoc(doc(db, "listings/invalid"), { ...listing, conditionSource }));
  await assertSucceeds(setDoc(doc(db, "listings/desk"), { ...flagged, condition: "Fair" }));
  await assertSucceeds(setDoc(doc(db, "listings/desk"), { ...flagged, condition: "Fair", title: "Edited study desk" }));
  // The app saves the whole listing, so leaving the field out removes the flag, even if the rating stays the same.
  await assertSucceeds(setDoc(doc(db, "listings/desk"), { ...listing, condition: "Fair" }));
  assert.equal("conditionSource" in (await getDoc(doc(db, "listings/desk"))).data(), false);
  await assertFails(updateDoc(doc(db, "listings/desk"), { conditionSource: "seller" }));
  await assertFails(updateDoc(doc(student("buyer").firestore(), "listings/desk"), { conditionSource: "ai-estimate" }));
});
test("the condition and AI flag are locked once a listing is reserved or sold", async () => {
  const db = student("seller").firestore();
  const target = doc(db, "listings/desk");
  for (const saved of [listing, flagged]) {
    for (const state of [{ status: "reserved", acceptedConversationId: "desk_buyer" }, { status: "sold", acceptedConversationId: "desk_buyer" }, { status: "sold" }]) {
      const current = { ...saved, ...state };
      await seedListing(current);
      await assertFails(updateDoc(target, { condition: "Fair" }));
      await assertFails(updateDoc(target, { conditionSource: saved.conditionSource ? deleteField() : "ai-estimate" }));
      if (saved.conditionSource) await assertFails(setDoc(target, { ...listing, ...state, title: "Edited study desk" }));
      await assertSucceeds(setDoc(target, { ...current, title: "Edited study desk" }));
    }
    // It also can't change in the same update that marks the item as sold.
    await seedListing(saved);
    await assertFails(updateDoc(target, { status: "sold", condition: "Fair" }));
    await assertFails(updateDoc(target, { status: "sold", conditionSource: saved.conditionSource ? deleteField() : "ai-estimate" }));
    await assertSucceeds(updateDoc(target, { status: "sold" }));
  }
});
test("AI-flagged listings can be reserved, and the rating can't change in that update", async () => {
  await seedListing(flagged);
  const db = student("seller").firestore();
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), "conversations/desk_buyer"), { ...conversation, requestStatus: "pending" }));
  const reserve = changes => {
    const batch = writeBatch(db);
    batch.update(doc(db, "conversations/desk_buyer"), { requestStatus: "accepted" });
    batch.update(doc(db, "listings/desk"), { status: "reserved", acceptedConversationId: "desk_buyer", ...changes });
    return batch.commit();
  };
  await assertFails(reserve({ condition: "Like new" }));
  await assertFails(reserve({ conditionSource: deleteField() }));
  await assertSucceeds(reserve({}));
});
for (const last of ["buyer", "seller"]) test(`AI-flagged exchanges can be completed when the ${last} confirms last`, async () => {
  await seedAccepted();
  await seedListing({ ...flagged, status: "reserved", acceptedConversationId: "desk_buyer" });
  for (const role of last === "buyer" ? ["seller", "buyer"] : ["buyer", "seller"]) await assertSucceeds(confirmExchange(student(role).firestore(), role));
  const sold = (await getDoc(doc(student("seller").firestore(), "listings/desk"))).data();
  assert.equal(sold.status, "sold");
  assert.equal(sold.conditionSource, "ai-estimate");
});
for (const last of ["buyer", "seller"]) test(`a cancelled AI-flagged exchange can be edited again when the ${last} agrees last`, async () => {
  await seedAccepted();
  await seedListing({ ...flagged, status: "reserved", acceptedConversationId: "desk_buyer" });
  await reportMeetup(student("buyer").firestore());
  for (const role of last === "buyer" ? ["seller", "buyer"] : ["buyer", "seller"]) {
    await assertSucceeds(commitPurchaseAction(student(role).firestore(), role, "desk_buyer", { type: "resolve-failed-meetup", resolution: "cancel" }));
  }
  const target = doc(student("seller").firestore(), "listings/desk");
  assert.equal((await getDoc(target)).data().status, "available");
  assert.equal((await getDoc(target)).data().conditionSource, "ai-estimate");
  await assertSucceeds(updateDoc(target, { condition: "Fair", conditionSource: deleteField() }));
});
test("AI-flagged listings can be reported and moderated, but only with their usual changes", async () => {
  await seedListing(flagged);
  await env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), "admins/mod"), {}));
  const db = student("buyer").firestore();
  const report = changes => {
    const batch = writeBatch(db);
    batch.set(doc(db, "reports/desk_buyer"), { reporterId: "buyer", listingId: "desk", reason: "The condition looks wrong.", createdAt: 1, status: "open" });
    batch.update(doc(db, "listings/desk"), { reportCount: 1, hidden: false, ...changes });
    return batch.commit();
  };
  await assertFails(report({ conditionSource: deleteField() }));
  await assertSucceeds(report({}));
  const moderated = doc(student("mod").firestore(), "listings/desk");
  await assertFails(updateDoc(moderated, { hidden: true, conditionSource: deleteField() }));
  await assertSucceeds(updateDoc(moderated, { hidden: true }));
  await assertSucceeds(updateDoc(moderated, { hidden: false, reportCount: 0 }));
  await assertSucceeds(updateDoc(moderated, { hidden: true, status: "sold" }));
});
test("clients can't read or change AI usage counts or saved estimates", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "aiUsage/2026-12-01"), { count: 1 });
    await setDoc(doc(context.firestore(), "aiUsage/2026-12-01/students/seller"), { count: 1 });
    await setDoc(doc(context.firestore(), "aiEstimates/one"), { listingId: "desk", sellerId: "seller", condition: "Good", createdAt: 1 });
  });
  const db = student("seller").firestore();
  for (const path of ["aiUsage/2026-12-01", "aiUsage/2026-12-01/students/seller"]) {
    await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(db, path), { count: 0 }));
  }
  await assertFails(getDocs(collection(db, "aiUsage")));
  await assertFails(getDocs(collection(db, "aiUsage/2026-12-01/students")));
  // A seller who could write one of these could fake the AI flag.
  await assertFails(getDoc(doc(db, "aiEstimates/one")));
  await assertFails(getDocs(query(collection(db, "aiEstimates"), where("sellerId", "==", "seller"))));
  await assertFails(setDoc(doc(db, "aiEstimates/two"), { listingId: "desk", sellerId: "seller", condition: "Like new", createdAt: 1 }));
  await assertFails(updateDoc(doc(db, "aiEstimates/one"), { condition: "Like new" }));
  await assertFails(deleteDoc(doc(db, "aiEstimates/one")));
});
test("example chats (demoExchanges): students can read them, nobody can write them from the app", async () => {
  const exchange = { listingId: "desk", buyerName: "Demo buyer", sellerName: "Demo seller", completedAt: 2, messages: [{ from: "buyer", text: "Is this still available?", createdAt: 1 }] };
  await env.withSecurityRulesDisabled(async context => { await setDoc(doc(context.firestore(), "demoExchanges/desk"), exchange); });
  const db = student("stranger").firestore();
  await assertSucceeds(getDoc(doc(db, "demoExchanges/desk")));
  await assertSucceeds(getDocs(collection(db, "demoExchanges")));
  // Signed out, or signed in without the UC Davis mark.
  const outsiders = [env.unauthenticatedContext(), ...tokenCases.filter(row => !row[2]).map(([, token], index) => env.authenticatedContext(`outsider${index}`, token))];
  for (const outsider of outsiders) {
    await assertFails(getDoc(doc(outsider.firestore(), "demoExchanges/desk")));
    await assertFails(getDocs(collection(outsider.firestore(), "demoExchanges")));
  }
  await assertFails(setDoc(doc(db, "demoExchanges/new"), { ...exchange, listingId: "new" }));
  await assertFails(updateDoc(doc(db, "demoExchanges/desk"), { buyerName: "Edited" }));
  await assertFails(deleteDoc(doc(db, "demoExchanges/desk")));
  await makeAdmin("mod");
  await assertFails(updateDoc(doc(student("mod").firestore(), "demoExchanges/desk"), { buyerName: "Edited" }));
});
test("saved items and block lists remain private", async () => {
  const buyer = student("buyer").firestore(); const stranger = student("stranger").firestore();
  await assertSucceeds(setDoc(doc(buyer, "users/buyer/saved/desk"), { createdAt: 1 }));
  await assertFails(getDocs(collection(stranger, "users/buyer/saved")));
  await assertFails(setDoc(doc(stranger, "users/buyer/blocks/seller"), { createdAt: 1 }));
});
test("onboarding profile is owner-only and type-checked", async () => {
  const buyer = student("buyer").firestore(); const stranger = student("stranger").firestore();
  const onboarding = { onboardingVersion: 1, intent: "both", categories: ["Seating", "Beds"], maxPrice: 25, area: "Central Davis", minCondition: "Good", guidelinesAcceptedAt: 0, completedAt: null, skippedSteps: [], checklistDismissed: false, updatedAt: 1 };
  // Owner may create, read and update their own profile.
  await assertSucceeds(setDoc(doc(buyer, "users/buyer"), onboarding));
  await assertSucceeds(getDoc(doc(buyer, "users/buyer")));
  await assertSucceeds(updateDoc(doc(buyer, "users/buyer"), { intent: "buy", moveTiming: "this-quarter", completedAt: 5, updatedAt: 2 }));
  // Another student can neither read nor write it.
  await assertFails(getDoc(doc(stranger, "users/buyer")));
  await assertFails(setDoc(doc(stranger, "users/buyer"), onboarding));
  // Unknown keys and bad enum values are rejected.
  await assertFails(setDoc(doc(buyer, "users/buyer"), { ...onboarding, surprise: true }));
  await assertFails(setDoc(doc(buyer, "users/buyer"), { ...onboarding, intent: "rent" }));
  await assertFails(setDoc(doc(buyer, "users/buyer"), { ...onboarding, maxPrice: 75 }));
  await assertFails(setDoc(doc(buyer, "users/buyer"), { ...onboarding, categories: ["Kitchen"] }));
  await assertFails(setDoc(doc(buyer, "users/buyer"), { ...onboarding, onboardingVersion: 2 }));
  // The profile document and the saved subcollection coexist under the same owner rules.
  await assertSucceeds(setDoc(doc(buyer, "users/buyer/saved/desk"), { createdAt: 1 }));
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
test("new listing ids are limited to 128 characters; existing longer ones can still be updated", async () => {
  const seller = student("seller").firestore();
  // App ids (UUIDs), seed-local ids, and the limit itself. Rules count characters, so 128 of these are 384 bytes.
  for (const id of [crypto.randomUUID(), "seed-24", "d".repeat(128), "字".repeat(128)]) await assertSucceeds(setDoc(doc(seller, "listings", id), listing));
  await assertFails(setDoc(doc(seller, "listings", "d".repeat(129)), listing));
  await assertFails(setDoc(doc(seller, "listings", "d".repeat(1411)), listing)); // the chat would work, but a condition report's id would be over 1,500 bytes
  const existing = "e".repeat(1411);
  await env.withSecurityRulesDisabled(async context => { await setDoc(doc(context.firestore(), "listings", existing), listing); });
  await assertSucceeds(updateDoc(doc(seller, "listings", existing), { price: 20 }));
  await assertSucceeds(setDoc(doc(seller, "listings", existing), { ...listing, price: 15 })); // how the app saves edits
});
test("messages are participant-only and cannot forge the sender", async () => {
  const buyer = student("buyer").firestore(); const stranger = student("stranger").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  await assertSucceeds(setDoc(doc(buyer, "conversations/desk_buyer/messages/hello"), { senderId: "buyer", text: "Hello!", createdAt: 1, sentAt: serverTimestamp() }));
  await assertFails(setDoc(doc(buyer, "conversations/desk_buyer/messages/spoof"), { senderId: "seller", text: "A forged message", createdAt: 1, sentAt: serverTimestamp() }));
  await assertFails(getDoc(doc(stranger, "conversations/desk_buyer")));
  await assertFails(getDocs(collection(stranger, "conversations/desk_buyer/messages")));
  await assertFails(getDoc(doc(stranger, "conversations/desk_buyer/messages/hello")));
  await assertFails(getDocs(collection(stranger, "conversations")));
  await assertFails(getDocs(collectionGroup(stranger, "messages")));
  await assertFails(setDoc(doc(stranger, "conversations/desk_buyer/messages/barge-in"), { senderId: "stranger", text: "Hello!", createdAt: 1, sentAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer/messages/hello"), { senderId: "seller" }));
  await assertSucceeds(getDocs(collection(student("seller").firestore(), "conversations/desk_buyer/messages")));
  await assertSucceeds(getDocs(query(collection(buyer, "conversations"), where("participantIds", "array-contains", "buyer"))));
});
test("new message ids are limited to 128 characters", async () => {
  const buyer = student("buyer").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  const send = id => setDoc(doc(buyer, "conversations/desk_buyer/messages", id), { senderId: "buyer", text: "Hello!", createdAt: 1, sentAt: serverTimestamp() });
  for (const id of [crypto.randomUUID(), "d".repeat(128)]) await assertSucceeds(send(id)); // the app uses UUIDs
  for (const id of ["d".repeat(129), "d".repeat(1450)]) await assertFails(send(id));
});
test("every message must carry the server's time, whatever createdAt says", async () => {
  const buyer = student("buyer").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  const send = (id, fields) => setDoc(doc(buyer, "conversations/desk_buyer/messages", id), { senderId: "buyer", text: "Hello!", createdAt: 1, ...fields });
  await assertFails(send("missing", {})); // the chat monitor would never find it
  for (const sentAt of [null, Date.now(), Timestamp.now(), Timestamp.fromMillis(1), Timestamp.fromMillis(253402300799000)]) await assertFails(send("faked", { sentAt }));
  await assertSucceeds(send("now", { sentAt: serverTimestamp() }));
  await assertSucceeds(send("future", { createdAt: 9000000000000000, sentAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer/messages/now"), { sentAt: serverTimestamp() }));
});
test("inbox previews must match a new message written in the same batch", async () => {
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  await assertFails(setDoc(doc(buyer, "conversations/desk_buyer"), { ...conversation, lastMessageText: "forged", lastMessageAt: 1, lastSenderId: "buyer", lastMessageId: "x" })); // not on create
  const send = (db, id, senderId, text, extra = {}) => { const batch = writeBatch(db);
    batch.set(doc(db, `conversations/desk_buyer/messages/${id}`), { senderId, text, createdAt: 5, sentAt: serverTimestamp() });
    batch.update(doc(db, "conversations/desk_buyer"), { lastMessageId: id, lastMessageText: text, lastMessageAt: 5, lastSenderId: senderId, ...extra }); return batch.commit(); };
  await assertSucceeds(send(buyer, "m1", "buyer", "Is this still available?", { buyerReadAt: 5 }));
  await assertSucceeds(send(seller, "m2", "seller", "Yes it is!", { sellerReadAt: 5 }));
  await assertFails(send(seller, "m3", "seller", "Hi", { buyerReadAt: 99 }));                // can't touch the other side's read time
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { lastMessageText: "Edited preview" }));           // preview alone
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { lastMessageId: "m1", lastMessageText: "Is this still available?", lastMessageAt: 5, lastSenderId: "buyer" })); // re-point to an old message
  const mismatch = writeBatch(buyer);
  mismatch.set(doc(buyer, "conversations/desk_buyer/messages/m4"), { senderId: "buyer", text: "Real text", createdAt: 6, sentAt: serverTimestamp() });
  mismatch.update(doc(buyer, "conversations/desk_buyer"), { lastMessageId: "m4", lastMessageText: "Different text", lastMessageAt: 6, lastSenderId: "buyer" });
  await assertFails(mismatch.commit());
  await assertFails(getDoc(doc(student("stranger").firestore(), "conversations/desk_buyer")));
});
test("each participant can only mark their own side as read", async () => {
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore(); const stranger = student("stranger").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  await assertSucceeds(updateDoc(doc(buyer, "conversations/desk_buyer"), { buyerReadAt: 10 }));
  await assertSucceeds(updateDoc(doc(seller, "conversations/desk_buyer"), { sellerReadAt: 10 }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { sellerReadAt: 99 }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { buyerReadAt: "yesterday" }));
  await assertFails(updateDoc(doc(buyer, "conversations/desk_buyer"), { buyerReadAt: 11, requestStatus: "accepted" }));
  await assertFails(updateDoc(doc(stranger, "conversations/desk_buyer"), { buyerReadAt: 10 }));
});
test("messages asking for shipping or delivery are rejected by the rules", async () => {
  const buyer = student("buyer").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  for (const [i, text] of ["Can you ship it to me?", "Please DELIVER it to my dorm", "I'll pay for FedEx", "mail it\nto me", "send it   to Sacramento",
    "can you shiping it", "could you d.e.l.i.v.e.r it", "s h i p it", "drop it off at my place?", "bring it over to my apartment"].entries()) {
    await assertFails(setDoc(doc(buyer, `conversations/desk_buyer/messages/ship${i}`), { senderId: "buyer", text, createdAt: 1, sentAt: serverTimestamp() }));
  }
  await assertSucceeds(setDoc(doc(buyer, "conversations/desk_buyer/messages/ok"), { senderId: "buyer", text: "Can I pick it up at Shields Library on Saturday? Our relationship with pick-ups is great.", createdAt: 1, sentAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(buyer, "conversations/desk_buyer/messages/ok2"), { senderId: "buyer", text: "It was delivered new and the box it shipped in is gone. I can bring it down to the lobby.", createdAt: 1, sentAt: serverTimestamp() }));
});
test("empty and whitespace-only messages are rejected by the rules", async () => {
  const buyer = student("buyer").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  for (const [i, text] of ["", "   ", "\n\t "].entries()) {
    await assertFails(setDoc(doc(buyer, `conversations/desk_buyer/messages/blank${i}`), { senderId: "buyer", text, createdAt: 1, sentAt: serverTimestamp() }));
  }
  await assertSucceeds(setDoc(doc(buyer, "conversations/desk_buyer/messages/padded"), { senderId: "buyer", text: "  Hi!  ", createdAt: 1, sentAt: serverTimestamp() }));
});
test("blocking either direction prevents new messages and requests", async () => {
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  await setDoc(doc(buyer, "conversations/desk_buyer"), conversation);
  await setDoc(doc(seller, "users/seller/blocks/buyer"), { createdAt: 1 });
  await assertFails(setDoc(doc(buyer, "conversations/desk_buyer/messages/hello"), { senderId: "buyer", text: "Hello!", createdAt: 1, sentAt: serverTimestamp() }));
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
const reportFor = (uid, listingId = "desk") => ({ reporterId: uid, listingId, reason: "Asks for payment first and shipping.", createdAt: 1, status: "open" });
// What the app does: create reports/{listing}_{uid} and bump the listing's count in one batch.
function reportBatch(db, uid, count, { listingId = "desk", reportId = `${listingId}_${uid}`, report = reportFor(uid, listingId) } = {}) {
  const batch = writeBatch(db);
  batch.set(doc(db, "reports", reportId), report);
  batch.update(doc(db, "listings", listingId), { reportCount: count, hidden: count >= 3 });
  return batch.commit();
}
async function makeAdmin(uid) { await env.withSecurityRulesDisabled(async context => { await setDoc(doc(context.firestore(), "admins", uid), { createdAt: 1 }); }); }
test("reports are write-only for students and cannot spoof the reporter", async () => {
  const buyer = student("buyer").firestore();
  await assertSucceeds(reportBatch(buyer, "buyer", 1));
  await assertFails(getDocs(collection(buyer, "reports")));
  await assertFails(getDoc(doc(buyer, "reports/desk_buyer")));
  await assertFails(reportBatch(student("other").firestore(), "other", 2, { report: reportFor("seller") }));
});
test("each student reports a listing once, never their own, and only together with the count", async () => {
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore(); const other = student("other").firestore();
  await assertFails(setDoc(doc(buyer, "reports/desk_buyer"), reportFor("buyer")));            // report without bumping the count
  await assertFails(updateDoc(doc(buyer, "listings/desk"), { reportCount: 1 }));                // count without a report
  await assertFails(reportBatch(buyer, "buyer", 1, { reportId: "random-id" }));                 // must use listingId_uid
  await assertFails(reportBatch(seller, "seller", 1));                                          // own listing
  await assertFails(reportBatch(buyer, "buyer", 2));                                            // +2 at once
  await assertSucceeds(reportBatch(buyer, "buyer", 1));
  await assertFails(reportBatch(buyer, "buyer", 2));                                            // second report by the same student
  await assertFails(updateDoc(doc(other, "listings/desk"), { hidden: true }));                  // students can't hide directly
  await assertFails(updateDoc(doc(seller, "listings/desk"), { reportCount: 0 }));               // owners can't clear reports
  await env.withSecurityRulesDisabled(async context => { await updateDoc(doc(context.firestore(), "listings/desk"), { hidden: true, reportCount: 3 }); });
  await assertFails(updateDoc(doc(seller, "listings/desk"), { hidden: false }));                // owners can't un-hide
  await assertSucceeds(updateDoc(doc(seller, "listings/desk"), { title: "Totally new desk title" })); // but can still edit
});
test("three reports from different students auto-hide the listing from everyone but the owner and admins", async () => {
  const buyer = student("buyer").firestore();
  await assertSucceeds(reportBatch(buyer, "buyer", 1));
  await assertSucceeds(reportBatch(student("r2").firestore(), "r2", 2));
  const r3 = student("r3").firestore(); const keepVisible = writeBatch(r3);                  // the 3rd report must hide it
  keepVisible.set(doc(r3, "reports/desk_r3"), reportFor("r3")); keepVisible.update(doc(r3, "listings/desk"), { reportCount: 3, hidden: false });
  await assertFails(keepVisible.commit());
  await assertSucceeds(reportBatch(student("r3").firestore(), "r3", 3));
  await assertFails(getDoc(doc(buyer, "listings/desk")));
  await assertSucceeds(getDocs(query(collection(buyer, "listings"), where("hidden", "==", false))));
  await assertSucceeds(getDoc(doc(student("seller").firestore(), "listings/desk")));
  await assertSucceeds(getDocs(query(collection(student("seller").firestore(), "listings"), where("ownerId", "==", "seller"))));
  await assertFails(setDoc(doc(buyer, "conversations/desk_buyer"), conversation));               // no new chats on hidden listings
  await makeAdmin("mod");
  await assertSucceeds(getDoc(doc(student("mod").firestore(), "listings/desk")));
});
test("only admins can read reports, restore, hide or take down listings", async () => {
  const buyer = student("buyer").firestore(); const seller = student("seller").firestore();
  for (const uid of ["buyer", "r2", "r3"]) await reportBatch(student(uid).firestore(), uid, ["buyer", "r2", "r3"].indexOf(uid) + 1);
  await assertFails(setDoc(doc(buyer, "admins/buyer"), { createdAt: 1 }));
  await assertFails(updateDoc(doc(seller, "listings/desk"), { hidden: false, reportCount: 0 }));
  await assertFails(updateDoc(doc(buyer, "reports/desk_buyer"), { status: "dismissed" }));
  await makeAdmin("mod"); const mod = student("mod").firestore();
  await assertSucceeds(getDoc(doc(mod, "admins/mod")));
  await assertFails(getDoc(doc(buyer, "admins/mod")));
  const open = await assertSucceeds(getDocs(query(collection(mod, "reports"), where("status", "==", "open"))));
  if (open.size !== 3) throw new Error(`expected 3 open reports, got ${open.size}`);
  await assertSucceeds(getDocs(query(collection(mod, "listings"), where("reportCount", ">", 0))));
  await assertFails(updateDoc(doc(mod, "listings/desk"), { title: "Admins can't edit content" }));
  await assertFails(updateDoc(doc(mod, "reports/desk_buyer"), { reason: "rewritten" }));
  const restore = writeBatch(mod);
  restore.update(doc(mod, "listings/desk"), { hidden: false, reportCount: 0 });
  open.docs.forEach(report => restore.update(report.ref, { status: "dismissed" }));
  await assertSucceeds(restore.commit());
  await assertSucceeds(getDoc(doc(buyer, "listings/desk")));
  await assertFails(reportBatch(buyer, "buyer", 1));                                            // dismissed reporters can't re-report
  await assertSucceeds(updateDoc(doc(mod, "listings/desk"), { hidden: true }));
  await assertFails(updateDoc(doc(mod, "listings/desk"), { status: "sold", hidden: false }));    // take-down must stay hidden
  await assertSucceeds(updateDoc(doc(mod, "listings/desk"), { status: "sold", hidden: true }));
  await assertFails(updateDoc(doc(mod, "listings/desk"), { reportCount: increment(5) }));
});
test("trust events and scores are moderator-read-only and never client-writable", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "trustEvents/sim-1-e000001"), { id: "sim-1-e000001", type: "no-show", subjectId: "seller", actorId: "buyer", role: "seller", createdAt: 1, source: "simulator", demo: true });
    await setDoc(doc(context.firestore(), "trustScores/seller"), { uid: "seller", score: 60, band: "review", needsReview: true, demo: true });
  });
  const seller = student("seller").firestore(); const buyer = student("buyer").firestore();
  await assertFails(getDoc(doc(seller, "trustScores/seller")));                                   // not even your own score
  await assertFails(getDoc(doc(buyer, "trustEvents/sim-1-e000001")));
  await assertFails(setDoc(doc(buyer, "trustEvents/forged"), { id: "forged", type: "no-show", subjectId: "seller", actorId: "buyer", role: "seller", createdAt: 1, source: "app", demo: false }));
  await assertFails(setDoc(doc(seller, "trustScores/seller"), { score: 0 }));
  await makeAdmin("mod"); const mod = student("mod").firestore();
  await assertSucceeds(getDoc(doc(mod, "trustScores/seller")));
  await assertSucceeds(getDocs(query(collection(mod, "trustScores"), where("needsReview", "==", true))));
  await assertSucceeds(getDoc(doc(mod, "trustEvents/sim-1-e000001")));
  // /admin lists reports about AI-estimated conditions separately.
  const aiReports = db => getDocs(query(collection(db, "trustEvents"), where("conditionSource", "==", "ai-estimate")));
  await assertSucceeds(aiReports(mod));
  await assertFails(aiReports(buyer));
  await assertFails(updateDoc(doc(mod, "trustScores/seller"), { needsReview: false }));            // scores are computed, not edited
  await assertFails(setDoc(doc(mod, "trustEvents/x"), { demo: true }));
});
test("trust findings and chat flags: moderators record decisions only, nobody else reads or writes", async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "trustFindings/seller"), { uid: "seller", summary: "Raised the price at pickup twice.", suggestedAction: "warn", status: "open", moderatorDecision: null, decidedBy: null, decidedAt: null, demo: false });
    await setDoc(doc(db, "chatFlags/c1_m1"), { conversationId: "c1", messageId: "m1", text: "Pay $80 now", category: "price-pressure", status: "open" });
    await setDoc(doc(db, "trustSubjects/seller"), { displayName: "Seller", createdAt: 1 });
    await setDoc(doc(db, "trustQueue/seller"), { queuedAt: 1 });
  });
  const seller = student("seller").firestore();
  for (const path of ["trustFindings/seller", "chatFlags/c1_m1", "trustSubjects/seller", "trustQueue/seller"]) await assertFails(getDoc(doc(seller, path)));
  await assertFails(setDoc(doc(seller, "trustQueue/seller"), { queuedAt: 2 }));
  await assertFails(updateDoc(doc(seller, "trustFindings/seller"), { moderatorDecision: "no-action", decidedBy: "seller", decidedAt: 2, status: "decided" }));
  await makeAdmin("mod"); const mod = student("mod").firestore();
  await assertSucceeds(getDoc(doc(mod, "trustSubjects/seller")));
  await assertFails(updateDoc(doc(mod, "trustFindings/seller"), { suggestedAction: "no-action" }));                       // can't rewrite Claude's finding
  await assertFails(updateDoc(doc(mod, "trustFindings/seller"), { moderatorDecision: "banned", decidedBy: "mod", decidedAt: 2, status: "decided" }));
  await assertFails(updateDoc(doc(mod, "trustFindings/seller"), { moderatorDecision: "warned", decidedBy: "someone-else", decidedAt: 2, status: "decided" }));
  await assertSucceeds(updateDoc(doc(mod, "trustFindings/seller"), { moderatorDecision: "warned", decidedBy: "mod", decidedAt: 2, status: "decided" }));
  await assertFails(setDoc(doc(mod, "trustFindings/new"), { summary: "x" }));
  await assertSucceeds(getDocs(query(collection(mod, "chatFlags"), where("status", "==", "open"))));
  await assertFails(updateDoc(doc(mod, "chatFlags/c1_m1"), { text: "edited" }));
  await assertSucceeds(updateDoc(doc(mod, "chatFlags/c1_m1"), { status: "dismissed" }));
});
test("photo uploads enforce student ownership, size and content type", async () => {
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
  await assertFails(listAll(ref(buyer, "listings"))); // folders can't be listed, so hidden listings' photos can't be found
  await assertFails(listAll(ref(buyer, "listings/seller/desk")));
});
