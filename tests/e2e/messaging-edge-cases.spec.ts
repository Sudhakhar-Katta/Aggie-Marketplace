import { expect, test } from "@playwright/test";
import { collection, doc, getDocs, query, serverTimestamp, setDoc, where, writeBatch } from "firebase/firestore";
import {
  blockOutsideRequests, box, bubbles, closeAll, directClient, log, notice, openChat, outcome, publishListing, send, sendButton, sendingButton, shots, signIn, uniqueId,
  type DirectClient,
} from "./messaging-helpers.ts";

// Messaging edge cases, with simulated students in their own browsers plus "direct" clients that skip the app
// and write to Firestore themselves (so the rules, not the UI, decide). Emulators only. Start `npm run dev:local`, then:
//   E2E_EMULATORS=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 npx playwright test messaging-edge-cases.spec.ts --trace off
// Gaps that are product decisions rather than bugs are recorded as "finding" annotations (shown in the report).
test.skip(!process.env.E2E_EMULATORS, "Needs the local emulators (npm run dev:local).");
test.setTimeout(240_000);

const finding = (description: string) => test.info().annotations.push({ type: "finding", description });
const pickupOnly = /This marketplace is pickup only/;

/** A message written straight to Firestore, the way the app writes it (message + inbox preview in one batch). */
function directMessage(client: DirectClient, conversationId: string, text: string, readField: "buyerReadAt" | "sellerReadAt", messageOnly = false) {
  const id = crypto.randomUUID(); const createdAt = Date.now();
  const batch = writeBatch(client.db);
  batch.set(doc(client.db, "conversations", conversationId, "messages", id), { senderId: client.uid, text, createdAt, sentAt: serverTimestamp() });
  if (!messageOnly) batch.update(doc(client.db, "conversations", conversationId), { lastMessageId: id, lastMessageText: text, lastMessageAt: createdAt, lastSenderId: client.uid, [readField]: createdAt });
  return batch.commit();
}
function directConversation(client: DirectClient, listing: { id: string; title: string }, seller: { uid: string; name: string }, buyerName: string, overrides: Record<string, unknown> = {}) {
  const data = { listingId: listing.id, listingTitle: listing.title, buyerId: client.uid, sellerId: seller.uid, participantIds: [client.uid, seller.uid],
    buyerName, sellerName: seller.name, createdAt: Date.now(), requestStatus: "none", ...overrides };
  return setDoc(doc(client.db, "conversations", `${listing.id}_${client.uid}`), data);
}

test("a sold or removed listing: no new chats, and the open chat says it's gone and stops offering \"Request to buy\"", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const buyer = await signIn(browser, "Bea");
  const listing = await publishListing(seller);
  const chat = await openChat(buyer, listing.url, "Sam");
  await send(buyer.page, "Hi! Is it still available?");

  // Seller removes it ("Mark as sold" is also how a listing is taken down).
  await seller.page.goto(listing.url);
  await seller.page.getByRole("button", { name: "Mark as sold" }).click();
  await expect(notice(seller.page, "Listing marked as sold")).toBeVisible({ timeout: 30_000 });

  // A new buyer can't start a chat, in the app or by writing to Firestore directly.
  const late = await signIn(browser, "Lou");
  await late.page.goto(listing.url);
  await expect(late.page.getByRole("button", { name: "Message Sam" })).toHaveCount(0);
  const lateDirect = await directClient(late.uid);
  expect(await outcome(directConversation(lateDirect, listing, seller, "Lou"))).toBe("permission-denied");
  await lateDirect.close();

  // The existing chat is still there for both students, and asking to buy is refused.
  await buyer.page.goto(chat);
  await expect(bubbles(buyer.page)).toHaveText(["Hi! Is it still available?"], { timeout: 30_000 });
  // The chat says the item is gone, and "Request to buy" is no longer offered.
  await expect(buyer.page.getByText("This item has been sold or taken down, so it can’t be requested any more.", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(buyer.page.getByRole("button", { name: "Request to buy" })).toHaveCount(0);
  // Messages still go through after the item is sold, so the two can still wrap up.
  await send(buyer.page, "Ah, too late. Thanks anyway!");
  await seller.page.goto("/inbox");
  await expect(log(seller.page).getByText("Ah, too late. Thanks anyway!")).toBeVisible({ timeout: 30_000 });
  await buyer.page.screenshot({ path: shots("edge-1-sold-listing-buyer-chat") });
  await closeAll(seller, buyer, late);
});

test("blocking: the blocker can't send, the blocked student's messages never arrive (with a plain notice), and unblocking restores the chat", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const buyer = await signIn(browser, "Bea");
  const listing = await publishListing(seller);
  await openChat(buyer, listing.url, "Sam");
  await send(buyer.page, "Hello!");
  await seller.page.goto("/inbox");
  await expect(log(seller.page).getByText("Hello!")).toBeVisible({ timeout: 30_000 });

  // Sam blocks Bea from the chat header.
  await seller.page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(seller.page.getByText("You’ve blocked this student. Unblock them to send messages.")).toBeVisible({ timeout: 30_000 });
  await expect(box(seller.page)).toHaveCount(0);

  // Bea's app doesn't know she's blocked; the rules refuse her message and Sam never sees it.
  await box(buyer.page).fill("Are you there?");
  await sendButton(buyer.page).click();
  await buyer.page.waitForTimeout(3_000);
  await expect(log(seller.page).getByText("Are you there?")).toHaveCount(0);
  await expect(log(buyer.page).getByText("Are you there?")).toHaveCount(0); // Not left looking "sent".
  // She gets a plain sentence (not Firebase's error text, and not the word "blocked"), and her draft is kept.
  await expect(notice(buyer.page, "This message couldn’t be sent. This chat isn’t accepting new messages.")).toBeVisible({ timeout: 30_000 });
  await expect(buyer.page.getByText(/PERMISSION_DENIED|evaluation error/)).toHaveCount(0);
  await expect(box(buyer.page)).toHaveValue("Are you there?");
  await buyer.page.screenshot({ path: shots("edge-2-blocked-student-sends") });

  // Skipping the app doesn't help: both directions are refused by the rules.
  const [samDirect, beaDirect] = await Promise.all([directClient(seller.uid), directClient(buyer.uid)]);
  const conversationId = `${listing.id}_${buyer.uid}`;
  expect(await outcome(directMessage(beaDirect, conversationId, "sneaking past the block", "buyerReadAt"))).toBe("permission-denied");
  expect(await outcome(directMessage(samDirect, conversationId, "messaging someone I blocked", "sellerReadAt"))).toBe("permission-denied");

  // Unblocking brings messaging back for both.
  await seller.page.getByRole("button", { name: "Unblock", exact: true }).click();
  await expect(box(seller.page)).toBeVisible({ timeout: 30_000 });
  await send(seller.page, "Sorry, wrong button!");
  await expect(log(buyer.page).getByText("Sorry, wrong button!")).toBeVisible({ timeout: 30_000 });
  await Promise.all([samDirect.close(), beaDirect.close()]);
  await closeAll(seller, buyer);
});

test("a seller can't message themselves about their own listing", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const listing = await publishListing(seller);
  await seller.page.goto(listing.url);
  await expect(seller.page.getByRole("button", { name: "Mark as sold" })).toBeVisible({ timeout: 30_000 });
  await expect(seller.page.getByRole("button", { name: /^Message / })).toHaveCount(0);

  // Writing the chat directly is refused too: as buyer and seller at once, or as the "buyer" of your own item.
  const direct = await directClient(seller.uid);
  expect(await outcome(directConversation(direct, listing, { uid: seller.uid, name: "Sam" }, "Sam"))).toBe("permission-denied");
  expect(await outcome(directConversation(direct, listing, { uid: uniqueId("nobody"), name: "Sam" }, "Sam"))).toBe("permission-denied");
  await direct.close();
  await closeAll(seller);
});

test("two tabs for the same student stay in sync, and unread counts are right in both", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const buyer = await signIn(browser, "Bea");
  const listing = await publishListing(seller);
  const chat = await openChat(buyer, listing.url, "Sam");
  await send(buyer.page, "First message from my laptop.");

  // Sam has a second tab (think phone + laptop) in the same signed-in browser.
  const samPhone = await seller.context.newPage();
  await blockOutsideRequests(samPhone);
  await samPhone.goto("/dashboard");
  await seller.page.goto("/dashboard");
  for (const page of [seller.page, samPhone]) await expect(page.getByLabel("1 unread").first()).toBeVisible({ timeout: 30_000 });

  // Reading it on the phone clears the badge on the laptop too.
  await samPhone.goto("/inbox");
  await expect(log(samPhone).getByText("First message from my laptop.")).toBeVisible({ timeout: 30_000 });
  await expect(seller.page.getByLabel("1 unread")).toHaveCount(0, { timeout: 30_000 });

  // Reply from the phone, keep chatting from the laptop: both tabs show the same chat.
  await seller.page.goto("/inbox");
  await send(samPhone, "Replying from my phone.");
  await expect(log(seller.page).getByText("Replying from my phone.")).toBeVisible({ timeout: 30_000 });
  await send(seller.page, "And now from my laptop.");
  await expect(log(buyer.page).getByText("And now from my laptop.")).toBeVisible({ timeout: 30_000 });
  const expected = ["First message from my laptop.", "Replying from my phone.", "And now from my laptop."];
  for (const page of [seller.page, samPhone, buyer.page]) await expect(bubbles(page)).toHaveText(expected, { timeout: 30_000 });
  expect(buyer.page.url()).toBe(chat);
  await closeAll(seller, buyer);
});

test("offline, then back online: the chat says so, the message is marked “Not sent yet”, and it arrives once when the connection returns", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const buyer = await signIn(browser, "Bea");
  const listing = await publishListing(seller);
  await openChat(buyer, listing.url, "Sam");
  await send(buyer.page, "Online message.");
  await seller.page.goto("/inbox");
  await expect(log(seller.page).getByText("Online message.")).toBeVisible({ timeout: 30_000 });

  await buyer.context.setOffline(true);
  await expect(buyer.page.getByText("You’re offline. Messages will send when you’re back online.")).toBeVisible({ timeout: 10_000 });
  await box(buyer.page).fill("Sent with no signal.");
  await sendButton(buyer.page).click();
  // The box clears, the message shows in Bea's chat marked "Not sent yet", and Send says "Sending…".
  await expect(box(buyer.page)).toHaveValue("");
  const offlineBubble = log(buyer.page).locator(".message").filter({ hasText: "Sent with no signal." });
  await expect(offlineBubble.locator("small")).toContainText("Not sent yet", { timeout: 10_000 });
  await expect(sendingButton(buyer.page)).toBeVisible();
  await buyer.page.waitForTimeout(3_000);
  await expect(log(seller.page).getByText("Sent with no signal.")).toHaveCount(0);
  await buyer.page.screenshot({ path: shots("edge-3-offline-buyer") });

  await buyer.context.setOffline(false);
  await expect(log(seller.page).getByText("Sent with no signal.")).toBeVisible({ timeout: 60_000 });
  await expect(offlineBubble.locator("small")).not.toContainText(/Not sent yet|Sending…/, { timeout: 30_000 });
  await expect(buyer.page.getByText("You’re offline.", { exact: false })).toHaveCount(0);
  await expect(sendingButton(buyer.page)).toHaveCount(0);
  await seller.page.waitForTimeout(2_000);
  for (const page of [seller.page, buyer.page]) await expect(bubbles(page)).toHaveText(["Online message.", "Sent with no signal."]);
  await closeAll(seller, buyer);
});

test("spam and limits: an 11th message within 30 seconds is held back, 2,000 characters is the most, and empty messages are refused", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const buyer = await signIn(browser, "Bea");
  const listing = await publishListing(seller);
  await openChat(buyer, listing.url, "Sam");

  // The box stops at 2,000 characters, and a full-length message goes through.
  const long = "a".repeat(1999) + "z";
  await box(buyer.page).fill(long + "overflow");
  await expect(box(buyer.page)).toHaveValue(long);
  await sendButton(buyer.page).click();
  await expect(sendingButton(buyer.page)).toHaveCount(0, { timeout: 30_000 });
  await seller.page.goto("/inbox");
  await expect.poll(async () => (await bubbles(seller.page).last().innerText()).length, { timeout: 30_000 }).toBe(2000);

  // A burst: 10 messages in 30 seconds per chat is the most. The 11th is held back with a notice, and its text is kept.
  const burst = Array.from({ length: 9 }, (_, index) => `Quick message ${index + 1}`);
  for (const text of burst) await send(buyer.page, text, "enter");
  await box(buyer.page).fill("One too many");
  await box(buyer.page).press("Enter");
  await expect(notice(buyer.page, "You’re sending messages quickly. Wait a few seconds, then try again.")).toBeVisible({ timeout: 10_000 });
  await expect(box(buyer.page)).toHaveValue("One too many");
  await expect(bubbles(seller.page)).toHaveCount(10, { timeout: 30_000 });
  await expect(bubbles(seller.page).last()).toHaveText("Quick message 9");
  await seller.page.waitForTimeout(1_000);
  await expect(log(seller.page).getByText("One too many")).toHaveCount(0);
  finding("The burst limit is in the app only. A student who skips the app can still send faster; the other student can block them.");

  // Skipping the app: 2,001 characters, an empty message and a whitespace-only one are refused by the rules.
  const direct = await directClient(buyer.uid);
  const conversationId = `${listing.id}_${buyer.uid}`;
  expect(await outcome(directMessage(direct, conversationId, "b".repeat(2001), "buyerReadAt", true))).toBe("permission-denied");
  expect(await outcome(directMessage(direct, conversationId, "", "buyerReadAt", true))).toBe("permission-denied");
  const blank = await outcome(directMessage(direct, conversationId, "   ", "buyerReadAt", true));
  if (blank === "allowed") finding("The rules accept a whitespace-only message from a student who skips the app (the app itself refuses it).");
  // A message that claims to be from someone else is refused.
  const forged = writeBatch(direct.db);
  forged.set(doc(direct.db, "conversations", conversationId, "messages", crypto.randomUUID()), { senderId: seller.uid, text: "I'm Sam, honest", createdAt: Date.now(), sentAt: serverTimestamp() });
  expect(await outcome(forged.commit())).toBe("permission-denied");
  await direct.close();
  await seller.page.screenshot({ path: shots("edge-4-fifty-messages-seller") });
  await closeAll(seller, buyer);
});

test("pickup-only check: shipping requests, misspellings and drop-off asks are refused in the app and by the rules", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const buyer = await signIn(browser, "Bea");
  const listing = await publishListing(seller);
  await openChat(buyer, listing.url, "Sam");
  const direct = await directClient(buyer.uid);
  const conversationId = `${listing.id}_${buyer.uid}`;

  const refused = ["Can you SHIP it?", "Could you deliver it Friday?", "Please send it to my dorm", "I'll pay extra via UPS", "can you mail it", "Delivery would be great",
    "Can you shiping it?", "could you d.e.l.i.v.e.r it", "Can you drop it off at my place?", "Could you bring it over to my apartment?"];
  for (const text of refused) {
    await box(buyer.page).fill(text);
    await sendButton(buyer.page).click();
    await expect(notice(buyer.page, pickupOnly)).toBeVisible();
    await expect(box(buyer.page)).toHaveValue(text); // The draft is kept so it can be reworded.
    expect(await outcome(directMessage(direct, conversationId, text, "buyerReadAt")), text).toBe("permission-denied");
  }
  await box(buyer.page).fill("");

  // Contact and payment details are allowed on purpose (payment is agreed before meeting; the chat notice says to keep
  // personal details private), and so is a meetup plan.
  const allowed = ["Text me at 530-555-0123", "My Venmo is @bea-aggie", "I can bring it down to the lobby at the MU"];
  for (const text of allowed) expect(await outcome(directMessage(direct, conversationId, text, "buyerReadAt")), text).toBe("allowed");
  await seller.page.goto("/inbox");
  await expect(bubbles(seller.page)).toHaveText(allowed, { timeout: 30_000 }); // None of the refused ones arrived.
  await seller.page.screenshot({ path: shots("edge-5-pickup-check-workarounds") });
  await direct.close();
  await closeAll(seller, buyer);
});

test("a seller with 20 buyers on one item: 20 separate chats, the right unread count, and buyers can't see each other's chats", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const listing = await publishListing(seller);
  const buyers = await Promise.all(Array.from({ length: 20 }, (_, index) => directClient(uniqueId(`buyer${index + 1}`))));
  await Promise.all(buyers.map(async (client, index) => {
    await directConversation(client, listing, seller, `Buyer ${index + 1}`);
    await directMessage(client, `${listing.id}_${client.uid}`, `Hi, this is Buyer ${index + 1}. Still available?`, "buyerReadAt");
  }));

  await seller.page.goto("/inbox");
  const rows = seller.page.getByRole("navigation", { name: "Your conversations" }).getByRole("link");
  await expect(rows).toHaveCount(20, { timeout: 30_000 });
  // The newest chat opens automatically and is read, leaving 19 unread.
  await expect(seller.page.getByLabel("19 unread").first()).toBeVisible({ timeout: 30_000 });
  await rows.filter({ hasText: "Buyer 7" }).click();
  await expect(log(seller.page).getByText("Hi, this is Buyer 7. Still available?")).toBeVisible({ timeout: 30_000 });
  await expect(bubbles(seller.page)).toHaveCount(1);
  await expect(seller.page.getByLabel("18 unread").first()).toBeVisible({ timeout: 30_000 });
  await send(seller.page, "Yes! Buyer 7, want to meet tomorrow?");
  await seller.page.screenshot({ path: shots("edge-6-twenty-buyers-seller-inbox") });

  // Each buyer lists only their own chat, and can't read or write another buyer's chat.
  const [first, second] = buyers;
  const mine = await getDocs(query(collection(first.db, "conversations"), where("participantIds", "array-contains", first.uid)));
  expect(mine.docs.map(item => item.id)).toEqual([`${listing.id}_${first.uid}`]);
  const otherChat = `${listing.id}_${second.uid}`;
  expect(await outcome(getDocs(collection(first.db, "conversations", otherChat, "messages")))).toBe("permission-denied");
  expect(await outcome(directMessage(first, otherChat, "Butting in", "buyerReadAt", true))).toBe("permission-denied");
  expect(await outcome(getDocs(query(collection(first.db, "conversations"), where("listingId", "==", listing.id))))).toBe("permission-denied");
  await Promise.all(buyers.map(client => client.close()));
  await closeAll(seller);
});

test("signed out mid-chat: nothing is sent, and the half-typed message comes back after signing in again", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const buyer = await signIn(browser, "Bea");
  const listing = await publishListing(seller);
  const chat = await openChat(buyer, listing.url, "Sam");
  await send(buyer.page, "Before signing out.");
  await box(buyer.page).fill("Half-typed message when my sign-in ends");

  // The sign-in ends in another tab of the same browser (as when it expires or is signed out elsewhere).
  const other = await buyer.context.newPage();
  await blockOutsideRequests(other);
  await other.goto("/profile");
  await other.getByRole("button", { name: "Sign out" }).click();
  await buyer.page.waitForTimeout(3_000);

  // The chat gives way to the sign-in prompt, and nothing is sent.
  await expect(box(buyer.page)).toHaveCount(0, { timeout: 30_000 });
  await buyer.page.screenshot({ path: shots("edge-7-signed-out-mid-chat") });
  await seller.page.goto("/inbox");
  await expect(log(seller.page).getByText("Before signing out.")).toBeVisible({ timeout: 30_000 });
  await seller.page.waitForTimeout(2_000);
  await expect(log(seller.page).getByText("Half-typed message when my sign-in ends")).toHaveCount(0);
  // Signed out, the chat link no longer shows the conversation.
  await buyer.page.goto(chat);
  await buyer.page.waitForTimeout(2_000);
  await expect(buyer.page.getByText("Before signing out.")).toHaveCount(0);

  // Signing back in (same account, same tab) brings the half-typed message back, ready to send.
  await buyer.page.goto("/login");
  await buyer.page.getByLabel("Test account ID").fill(buyer.uid);
  await buyer.page.getByRole("button", { name: "Sign in as a test student" }).click();
  await expect(buyer.page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  await buyer.page.goto(chat);
  await expect(box(buyer.page)).toHaveValue("Half-typed message when my sign-in ends", { timeout: 30_000 });
  await sendButton(buyer.page).click();
  await expect(log(seller.page).getByText("Half-typed message when my sign-in ends")).toBeVisible({ timeout: 30_000 });

  // Signing out on purpose (Sign out in this tab) clears this tab's drafts.
  await box(buyer.page).fill("Draft on a shared computer");
  await buyer.page.goto("/profile");
  await buyer.page.getByRole("button", { name: "Sign out" }).click();
  await expect.poll(() => buyer.page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith("aggie-chat-draft-")).length), { timeout: 10_000 }).toBe(0);
  await closeAll(seller, buyer);
});
