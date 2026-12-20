import { expect, test } from "@playwright/test";
import { box, log, publishListing, send, shots, signIn } from "./messaging-helpers.ts";

// Two simulated students message each other through the real app, the real Firestore rules and live listeners.
// Opt-in, because preview mode has no accounts. Start `npm run dev:local`, then run:
//   E2E_EMULATORS=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 npx playwright test two-student-messaging.spec.ts --trace off
// Each student has their own browser context (their own sign-in), made with the emulator-only test sign-in.
// Every non-local request is blocked, so this can't reach the real project.
test.skip(!process.env.E2E_EMULATORS, "Needs the local emulators (npm run dev:local).");
test.setTimeout(180_000);

test("two students message each other live, and a third student can't read their chat", async ({ browser }) => {
  const seller = await signIn(browser, "Sam");
  const buyer = await signIn(browser, "Bea");
  const { url: listingUrl, title } = await publishListing(seller);

  // Buyer finds the listing and opens a chat with the seller.
  await buyer.page.goto(listingUrl);
  await buyer.page.getByRole("button", { name: "Message Sam" }).click();
  await expect(buyer.page).toHaveURL(/\/inbox\?conversation=/, { timeout: 30_000 });
  const conversationUrl = buyer.page.url();
  await send(buyer.page, "Hi Sam! Is the desk still available?");
  await expect(log(buyer.page).getByText("Hi Sam! Is the desk still available?")).toBeVisible();

  // Pickup only: the shipping check stops this before anything is sent, and the other student never sees it.
  await box(buyer.page).fill("Could you ship it to my apartment?");
  await buyer.page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(buyer.page.getByText(/This marketplace is pickup only/).first()).toBeVisible();
  await box(buyer.page).fill("");

  // Seller sees an unread badge without reloading, then the message in the inbox.
  await seller.page.goto("/dashboard");
  await expect(seller.page.getByLabel("1 unread").first()).toBeVisible({ timeout: 30_000 });
  await seller.page.screenshot({ path: shots("1-seller-unread-badge") });
  await seller.page.goto("/inbox");
  const row = seller.page.getByRole("navigation", { name: "Your conversations" }).getByRole("link", { name: new RegExp(title) });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(row).toContainText("Bea");
  await expect(log(seller.page).getByText("Hi Sam! Is the desk still available?")).toBeVisible({ timeout: 30_000 });
  await expect(log(seller.page).getByText("Could you ship it")).toHaveCount(0);
  await expect(seller.page.getByLabel("1 unread")).toHaveCount(0); // Opening the chat marks it read.

  // A live back-and-forth: each side sees the other's message arrive without reloading.
  await send(seller.page, "Yes! I can meet at the MU tomorrow at 4.");
  await expect(log(buyer.page).getByText("Yes! I can meet at the MU tomorrow at 4.")).toBeVisible({ timeout: 30_000 });
  await send(buyer.page, "Perfect, see you then.");
  await expect(log(seller.page).getByText("Perfect, see you then.")).toBeVisible({ timeout: 30_000 });

  // Both sides show the same three messages in the same order, with the right sender on each.
  const expected = ["Hi Sam! Is the desk still available?", "Yes! I can meet at the MU tomorrow at 4.", "Perfect, see you then."];
  for (const student of [buyer, seller]) {
    await expect(log(student.page).locator(".message p")).toHaveText(expected);
    await expect(log(student.page).locator(".message.mine p")).toHaveText(student === buyer ? [expected[0], expected[2]] : [expected[1]]);
  }
  await buyer.page.screenshot({ path: shots("2-buyer-chat") });
  await seller.page.screenshot({ path: shots("3-seller-chat") });

  // The chat is saved: it comes back after a reload.
  await buyer.page.reload();
  await expect(log(buyer.page).locator(".message p")).toHaveText(expected, { timeout: 30_000 });

  // A third student can't open the chat or see any of it.
  const outsider = await signIn(browser, "Oli");
  await outsider.page.goto(conversationUrl);
  await expect(outsider.page.getByRole("heading", { name: "Inbox" })).toBeVisible({ timeout: 30_000 });
  await outsider.page.waitForTimeout(2_000); // Give any listener time to (wrongly) deliver.
  for (const text of expected) await expect(outsider.page.getByText(text)).toHaveCount(0);
  await expect(outsider.page.getByText(title)).toHaveCount(0);
  await outsider.page.screenshot({ path: shots("4-outsider-sees-nothing") });

  for (const student of [seller, buyer, outsider]) await student.context.close();
});
