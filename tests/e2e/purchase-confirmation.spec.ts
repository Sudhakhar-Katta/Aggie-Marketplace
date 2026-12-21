import { test, expect, type Page } from "@playwright/test";

/** Preview fixtures stand in for the other student's activity; no seller is simulated in the product. */
async function seedExchange(page: Page, role: "buyer" | "seller", otherConfirmed = false, free = false) {
  // Seed before the app starts, and only once per tab so a reload keeps what the test saved.
  // Seeding from an open page raced the app's first save of its own preview state, which could replace the seed.
  await page.addInitScript(({ role, otherConfirmed, free }) => {
    if (sessionStorage.getItem("exchange-seeded")) return;
    sessionStorage.setItem("exchange-seeded", "1");
    const uid = "preview-student";
    const buyerId = role === "buyer" ? uid : "fixture-buyer";
    const sellerId = role === "seller" ? uid : "fixture-seller";
    const timestamp = { seconds: 1794873600, nanoseconds: 0 };
    localStorage.setItem("aggie-preview-v1", JSON.stringify({
      saved: [], skipped: [], blocked: [],
      listings: [{ id: "exchange-desk", ownerId: sellerId, ownerName: "Seller", title: "Campus study desk", description: "A sturdy desk ready for an in-person campus exchange.",
        price: free ? 0 : 25, category: "Desks & tables", condition: "Good", area: "On campus", dimensions: "40 × 20 × 30 in", imageUrls: ["/images/desk.png"],
        createdAt: 1, status: "reserved", acceptedConversationId: "exchange-chat" }],
      conversations: [{ id: "exchange-chat", listingId: "exchange-desk", listingTitle: "Campus study desk", buyerId, sellerId,
        buyerName: "Buyer", sellerName: "Seller", participantIds: [buyerId, sellerId], requestStatus: "accepted", createdAt: 1,
        ...(otherConfirmed ? { [role === "buyer" ? "sellerConfirmedAt" : "buyerConfirmedAt"]: timestamp } : {}) }],
    }));
  }, { role, otherConfirmed, free });
  await page.goto("/inbox?conversation=exchange-chat");
}

for (const width of [375, 768, 1280]) {
  test(`buyer confirmation requires both acknowledgments and persists at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await seedExchange(page, "buyer");
    const confirm = page.getByRole("button", { name: "Confirm my part of the exchange" });
    await expect(confirm).toBeDisabled();
    await page.getByLabel("I received the furniture in person.", { exact: true }).check();
    await expect(confirm).toBeDisabled();
    await page.getByLabel("I made the agreed payment directly to the seller.", { exact: true }).check();
    await expect(confirm).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator(".purchase-confirmation").screenshot({ path: `test-results/purchase-confirmation-${width}.png` });
    await confirm.click();
    await expect(page.getByText("You have confirmed. Waiting for the seller to confirm.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText("You have confirmed. Waiting for the seller to confirm.", { exact: true })).toBeVisible();
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem("aggie-preview-v1")!));
    expect(state.listings[0].status).toBe("reserved");
    expect(state.conversations[0].completedAt).toBeUndefined();
  });
}

for (const role of ["buyer", "seller"] as const) {
  test(`${role} can supply the second confirmation and see completion after refresh`, async ({ page }) => {
    await seedExchange(page, role, true);
    await page.getByLabel(role === "buyer" ? "I received the furniture in person." : "I handed the furniture to the buyer in person.", { exact: true }).check();
    await page.getByLabel(role === "buyer" ? "I made the agreed payment directly to the seller." : "I received the agreed payment directly from the buyer.", { exact: true }).check();
    await page.getByRole("button", { name: "Confirm my part of the exchange" }).click();
    await expect(page.getByText("Both students confirmed. This furniture is marked as sold.", { exact: false })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Both students confirmed. This furniture is marked as sold.", { exact: false })).toBeVisible();
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem("aggie-preview-v1")!));
    expect(state.listings[0].status).toBe("sold");
    expect(state.conversations[0].completedAt.seconds).toBeGreaterThan(0);
    expect(state.conversations[0].completedBy).toBe("preview-student");
  });
}

test("free furniture requires only the handoff acknowledgment", async ({ page }) => {
  await seedExchange(page, "seller", true, true);
  await expect(page.getByText("No payment was agreed for this exchange.", { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await page.getByLabel("I handed the furniture to the buyer in person.", { exact: true }).check();
  await page.getByRole("button", { name: "Confirm my part of the exchange" }).click();
  await expect(page.getByText("Both students confirmed. This furniture is marked as sold.", { exact: false })).toBeVisible();
});

test("failed meetup pauses completion; matching cancellation votes release the reservation", async ({ page }) => {
  await seedExchange(page, "buyer");
  await page.getByLabel("Did the meetup fail?").selectOption("no-show");
  await page.getByRole("button", { name: "Report failed meetup" }).click();
  await expect(page.getByText("This tells moderators Seller didn’t show up, and pauses completion.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Yes, report it" }).click();
  await expect(page.getByText("Completion paused:", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm my part of the exchange" })).toHaveCount(0);
  await page.getByRole("button", { name: "Agree to cancel and release reservation" }).click();
  await expect(page.getByRole("list", { name: "Meetup resolution choices" })).toContainText("Buyer: Agrees to cancel.");
  // Fixture supplies the other student's vote, then the buyer's changed vote closes the issue.
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("aggie-preview-v1")!);
    state.conversations[0].failedMeetup.buyerResolution = "resume";
    state.conversations[0].failedMeetup.sellerResolution = "cancel";
    localStorage.setItem("aggie-preview-v1", JSON.stringify(state));
  });
  await page.reload();
  await page.getByRole("button", { name: "Agree to cancel and release reservation" }).click();
  await expect(page.getByText("Both students agreed to cancel. The furniture is available again.", { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Both students agreed to cancel. The furniture is available again.", { exact: false })).toBeVisible();
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem("aggie-preview-v1")!));
  expect(state.listings[0].status).toBe("available");
  expect(state.listings[0].acceptedConversationId).toBeUndefined();
});

test("partially confirmed exchanges cannot cancel and blocked students cannot confirm", async ({ page }) => {
  await seedExchange(page, "seller", true);
  await page.getByLabel("Did the meetup fail?").selectOption("needs-rescheduling");
  await page.getByRole("button", { name: "Report failed meetup" }).click();
  await page.getByRole("button", { name: "Yes, report it" }).click();
  await expect(page.getByRole("button", { name: "Agree to cancel and release reservation" })).toBeDisabled();
  await page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(page.getByRole("button", { name: "Agree to resume exchange" })).toBeDisabled();
});
