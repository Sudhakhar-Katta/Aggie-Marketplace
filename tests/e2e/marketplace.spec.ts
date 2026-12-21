import { test, expect } from "@playwright/test";
import { previewBrowseCount } from "./sample-preview";

for (const width of [375, 768, 1280]) {
  test(`browse layout at ${width}px has no overflow and correct navigation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/browse");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Browse");
    await expect(page.locator(".listing-card")).toHaveCount(previewBrowseCount);
    const firstPhoto = page.locator(".listing-card img").first();
    await expect(firstPhoto).toHaveCSS("object-fit", "contain");
    await expect(firstPhoto).toHaveJSProperty("complete", true);
    expect(await firstPhoto.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByRole("navigation", { name: width < 768 ? "Mobile navigation" : "Main navigation", exact: true })).toBeVisible();
    const lastPhoto = page.locator(".listing-card img").last();
    await lastPhoto.scrollIntoViewIfNeeded();
    await expect(lastPhoto).toHaveJSProperty("complete", true);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: `test-results/browse-${width}.png`, fullPage: true });
  });
}
test("search, free budget filter, empty state and reset", async ({ page }) => {
  await page.goto("/browse");
  // A whole title, because several sample listings mention "solid wood".
  await page.getByRole("searchbox", { name: "Search furniture" }).fill("Solid wood study desk");
  await expect(page.locator(".listing-card")).toHaveCount(1);
  await expect(page.locator(".listing-card")).toContainText("Solid wood study desk");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Maximum price", { exact: true }).fill("0");
  await expect(page.getByRole("heading", { name: "Nothing matches yet." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(page.locator(".listing-card")).toHaveCount(previewBrowseCount);
});
test("saving persists through refresh and can be undone", async ({ page }) => {
  await page.goto("/browse");
  await page.getByRole("button", { name: "Save Compact linen loveseat", exact: true }).click();
  await page.goto("/saved");
  await expect(page.locator(".listing-card")).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Compact linen loveseat" })).toBeVisible();
  await page.getByRole("button", { name: "Unsave Compact linen loveseat", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nothing saved yet." })).toBeVisible();
});
test("Discover supports keyboard save/skip with retained focus", async ({ page }) => {
  await page.goto("/discover"); await page.getByRole("button", { name: "Swipe", exact: true }).click();
  const deck = page.getByRole("region", { name: /^Discover furniture/ });
  const first = await page.locator(".swipe-stage .furniture-card h2").innerText();
  await deck.focus(); await page.keyboard.press("ArrowRight");
  await expect(deck).toBeFocused();
  await expect(page.locator(".swipe-stage .furniture-card h2")).not.toHaveText(first);
  await page.keyboard.press("ArrowLeft");
  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: first, exact: true })).toBeVisible();
  await expect(page.locator(".listing-card")).toHaveCount(1);
});
test("Discover supports mouse dragging right to save and left to skip", async ({ page }) => {
  await page.goto("/discover"); await page.getByRole("button", { name: "Swipe", exact: true }).click();
  const first = await page.locator(".swipe-stage .furniture-card h2").innerText();
  async function drag(offset: number) {
    const box = (await page.locator(".swipe-stage .furniture-card img").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + offset, box.y + box.height / 2, { steps: 12 });
    await page.mouse.up();
  }
  await drag(150);
  await expect(page.locator(".swipe-stage .furniture-card h2")).not.toHaveText(first);
  const second = await page.locator(".swipe-stage .furniture-card h2").innerText();
  await drag(-150);
  await expect(page.locator(".swipe-stage .furniture-card h2")).not.toHaveText(second);
  await page.goto("/saved");
  await expect(page.locator(".listing-card")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: first, exact: true })).toBeVisible();
});
test("Discover supports a phone touch swipe", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/discover"); await page.getByRole("button", { name: "Swipe", exact: true }).click();
  const first = await page.locator(".swipe-stage .furniture-card h2").innerText();
  const box = (await page.locator(".swipe-stage .furniture-card img").boundingBox())!;
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (const offset of [20, 50, 80, 110, 140]) await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + offset, y }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator(".swipe-stage .furniture-card h2")).not.toHaveText(first);
  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: first, exact: true })).toBeVisible();
});
test("create, edit and archive a local preview listing", async ({ page }) => {
  await page.goto("/sell");
  const png = await page.evaluate(() => { const canvas = document.createElement("canvas"); canvas.width = 40; canvas.height = 40; const context = canvas.getContext("2d")!; context.fillStyle = "#0066ff"; context.fillRect(0, 0, 40, 40); return canvas.toDataURL("image/png").split(",")[1]; });
  await page.getByLabel(/^Photos/).setInputFiles({ name: "chair.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.getByLabel("Listing title").fill("My study chair");
  await page.getByLabel(/^Price/).fill("24.50");
  await page.getByLabel(/^Dimensions/).fill("20 × 20 × 30 in");
  await page.getByLabel("Tell us about it").fill("Comfortable study chair with a few small marks from everyday use.");
  // New listings start without a condition, and the form can't be submitted until the seller chooses one.
  await expect(page.getByLabel(/^Condition/)).toHaveValue("");
  await page.getByRole("button", { name: "Create preview listing" }).click();
  await expect(page).toHaveURL(/\/sell$/);
  await page.getByLabel(/^Condition/).selectOption("Good");
  await page.getByRole("button", { name: "Create preview listing" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My study chair");
  await expect(page.locator(".detail-price")).toHaveText("$24.50");
  await page.getByRole("link", { name: "Edit listing", exact: true }).click();
  await page.getByLabel("Listing title").fill("Updated study chair");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Updated study chair");
  await page.getByRole("button", { name: "Mark as sold" }).click();
  await page.getByRole("button", { name: "Yes, mark as sold" }).click();
  await expect(page.locator(".detail-copy > .status-badge")).toBeVisible();
});
for (const width of [375, 1280]) test(`AI-estimated conditions are labeled for buyers, can be replaced, and are locked once reserved at ${width}px`, async ({ page }) => {
  const note = "AI estimate: confirm condition with the seller";
  const requests: string[] = [];
  page.on("request", request => { if (request.url().includes("/api/listing-suggestions")) requests.push(request.url()); });
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/browse");
  const seed = (status: string, conditionSource?: string) => page.evaluate(([status, conditionSource]) => {
    const base = { ownerName: "Seller", title: "Flagged desk", description: "A desk for checking AI condition labels.", price: 10, category: "Desks & tables", condition: "Good", area: "Central Davis", dimensions: "40 in", imageUrls: ["/images/desk.png"], hidden: false, reportCount: 0, ...(conditionSource ? { conditionSource } : {}) };
    localStorage.setItem("aggie-preview-v1", JSON.stringify({ listings: [{ ...base, id: "mine", ownerId: "preview-student", status, createdAt: Date.now() }, { ...base, id: "theirs", ownerId: "other-seller", title: "Another flagged desk", status: "available", createdAt: Date.now() - 1 }], saved: [], skipped: [], conversations: [], blocked: [] }));
  }, [status, conditionSource]);
  await seed("available", "ai-estimate");
  await page.goto("/browse");
  await expect(page.locator(".listing-card").filter({ hasText: "Another flagged desk" })).toContainText(note);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto("/discover");
  await expect(page.locator(".swipe-stage .furniture-card")).toContainText(note);
  // On the listing page the note sits under the price and condition badge, in the copy beside the photo.
  await page.goto("/listings/theirs");
  await expect(page.locator(".detail-copy")).toContainText(note);
  await expect(page.getByText("check the piece before you pay", { exact: false })).toBeVisible();

  // Keeping the estimate keeps the label. Choosing the same rating yourself removes it.
  await page.goto("/sell?edit=mine");
  await expect(page.getByLabel(/^Condition/)).toHaveValue("ai-estimate");
  await page.getByLabel("Listing title").fill("Edited flagged desk");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edited flagged desk");
  await expect(page.locator(".detail-copy")).toContainText(note);
  await page.getByRole("link", { name: "Edit listing", exact: true }).click();
  await page.getByLabel(/^Condition/).selectOption("Good");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".detail-copy .condition-badge")).toHaveText("Good");
  await expect(page.locator(".detail-copy")).not.toContainText(note);

  // New photos need a new rating.
  await seed("available", "ai-estimate");
  await page.goto("/sell?edit=mine");
  await expect(page.getByLabel(/^Condition/)).toHaveValue("ai-estimate");
  await page.getByLabel(/^Photos/).setInputFiles("public/images/desk.png");
  await expect(page.getByLabel(/^Condition/)).toHaveValue("");
  await expect(page.getByLabel(/^Condition/).locator("option", { hasText: "AI estimate" })).toHaveCount(0);

  // Reserved listings can still be edited, but the condition (and a flagged listing's photos) can't change.
  await seed("reserved", "ai-estimate");
  await page.goto("/sell?edit=mine");
  await expect(page.getByLabel(/^Condition/)).toBeDisabled();
  await expect(page.getByLabel(/^Photos/)).toBeDisabled();
  await page.getByLabel("Listing title").fill("Reserved flagged desk");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reserved flagged desk");
  await expect(page.locator(".detail-copy")).toContainText(note);
  await seed("reserved");
  await page.goto("/sell?edit=mine");
  await expect(page.getByLabel(/^Condition/)).toBeDisabled();
  await expect(page.getByLabel(/^Photos/)).toBeEnabled();

  // Preview mode never contacts Claude or checks whether it's available.
  expect(requests).toEqual([]);
});
test("preview messaging, purchase requests, reporting and blocking are explicit", async ({ page }) => {
  await page.goto("/listings/sample-1");
  await page.getByRole("button", { name: "Report listing" }).click();
  await page.getByLabel("What should a moderator know?").fill("This is a sample report for a concerning listing.");
  await page.getByRole("button", { name: "Submit report" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Preview report saved in this browser" })).toBeVisible();
  await page.getByRole("button", { name: /^Message / }).click();
  await expect(page.getByText("Preview conversation.", { exact: false })).toBeVisible();
  await page.getByLabel("Message", { exact: true }).fill("Could you ship it to my apartment instead?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "pickup only" })).toBeVisible();
  await expect(page.getByRole("log")).not.toContainText("ship it to my apartment");
  await page.getByLabel("Message", { exact: true }).fill("Is this available for pickup this weekend?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("log")).toContainText("Is this available for pickup this weekend?");
  await page.getByRole("button", { name: "Request to buy" }).click();
  await page.getByRole("button", { name: "Cancel request" }).click();
  await expect(page.getByText("Cancel your request? You can’t ask again for this item.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await expect(page.getByRole("button", { name: "Cancel request" })).toBeVisible();
  await page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(page.getByText("You’ve blocked this student.", { exact: false })).toBeVisible();
  await page.goto("/browse"); await expect(page.getByRole("heading", { name: "Compact linen loveseat", exact: true })).toHaveCount(0);
});
test("reports reach the moderation page, where an admin can hide and restore a listing", async ({ page }) => {
  await page.goto("/listings/sample-2");
  await page.getByRole("button", { name: "Report listing" }).click();
  await page.getByLabel("What should a moderator know?").fill("Asked me to pay before pickup.");
  await page.getByRole("button", { name: "Submit report" }).click();
  await page.getByRole("link", { name: "Moderation", exact: true }).click();
  const card = page.getByRole("article", { name: "Review Solid wood study desk" });
  await expect(card).toContainText("Asked me to pay before pickup.");
  await card.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hidden, waiting for review (1)" })).toBeVisible();
  await page.goto("/browse"); await expect(page.locator(".listing-card")).toHaveCount(previewBrowseCount - 1);
  await page.goto("/admin");
  await page.getByRole("button", { name: "Restore listing" }).click();
  await expect(page.getByRole("heading", { name: "Hidden, waiting for review (0)" })).toBeVisible();
  await page.goto("/browse"); await expect(page.locator(".listing-card")).toHaveCount(previewBrowseCount);
});
test("in-app messaging: quick replies, Enter to send, previews and unread badges", async ({ page }) => {
  await page.goto("/listings/sample-1");
  await page.getByRole("button", { name: /^Message / }).click();
  await page.getByRole("button", { name: "Hi! Is this still available?" }).click();
  const box = page.getByLabel("Message", { exact: true });
  await expect(box).toHaveValue("Hi! Is this still available?");
  await box.press("Shift+Enter"); await box.pressSequentially("Thanks!");
  await expect(box).toHaveValue("Hi! Is this still available?\nThanks!");
  await box.press("Enter");
  await expect(page.getByRole("log")).toContainText("Hi! Is this still available?");
  await expect(page.getByRole("log")).toContainText("Today");
  await expect(page.locator(".conversation-preview")).toContainText("You: Hi! Is this still available? Thanks!");
  // Simulate a reply from the seller arriving while you are elsewhere.
  await page.goto("/browse");
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("aggie-preview-v1") ?? "{}");
    const chat = state.conversations[0]; const at = Date.now() + 1000;
    Object.assign(chat, { lastMessageId: "reply", lastMessageText: "Yes! Saturday works.", lastMessageAt: at, lastSenderId: chat.sellerId });
    localStorage.setItem("aggie-preview-v1", JSON.stringify(state));
    const key = `aggie-chat-${chat.id}`;
    localStorage.setItem(key, JSON.stringify([...JSON.parse(localStorage.getItem(key) ?? "[]"), { id: "reply", senderId: chat.sellerId, text: "Yes! Saturday works.", createdAt: at }]));
  });
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByLabel("1 unread")).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByRole("log")).toContainText("Yes! Saturday works.");
  await expect(page.locator(".conversation-preview")).toContainText("Yes! Saturday works.");
  await expect(page.getByLabel("1 unread")).toHaveCount(0);
});
