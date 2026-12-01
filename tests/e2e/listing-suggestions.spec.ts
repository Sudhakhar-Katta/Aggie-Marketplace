import { expect, test, type Page } from "@playwright/test";

// Opt-in, because preview mode never uses AI. Start `npm run dev:local`, then run:
//   E2E_EMULATORS=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 npx playwright test listing-suggestions.spec.ts --trace off
// Claude's replies are fake, and every non-local request is blocked, so this can't reach Claude or the real project.
test.skip(!process.env.E2E_EMULATORS, "Needs the local emulators (npm run dev:local).");

type Reply = { status?: number; body: unknown };
const bullets = "• Brown wood-look finish\n• Two drawers on the right\n• Light scratches on the top";
const suggestion = (rating: string, reasons = ["Light scratches on the top"], details: object = { title: "Brown desk with two drawers", category: "Desks & tables", description: bullets }): Reply =>
  ({ body: { photoProblem: "none", details, condition: { rating, reasons } } });

/** Signs in a new student, fakes the AI route and opens the form. `calls` holds each request's body. */
async function openForm(page: Page, reply: (call: number) => Reply | Promise<Reply>, features = { details: true, condition: true }) {
  const calls: { listingId: string; photos: string[] }[] = [];
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.fallback() : route.abort());
  await page.route("**/api/listing-suggestions", async route => {
    if (route.request().method() === "GET") return route.fulfill({ json: features });
    expect(route.request().headers().authorization).toMatch(/^Bearer .+/);
    calls.push(route.request().postDataJSON());
    const { status = 200, body } = await reply(calls.length);
    await route.fulfill({ status, json: body }).catch(() => undefined); // The page may have closed.
  });
  // Creates an account that's already verified. Each sign-up would count toward the site's 90 verification emails a day.
  const account = { email: `seller-${crypto.randomUUID()}@ucdavis.edu`, password: "local-emulator-only-12" };
  const created = await page.request.post("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-aggie-furniture-plus/accounts",
    { headers: { Authorization: "Bearer owner" }, data: { ...account, displayName: "Seller", emailVerified: true } });
  expect(created.ok()).toBe(true);
  await page.goto("/welcome?step=2");
  await page.getByRole("button", { name: "I have an account", exact: true }).click();
  await page.getByLabel("UC Davis email").fill(account.email);
  await page.locator(".password-field input").fill(account.password);
  await page.locator(".auth-form button[type=submit]").click();
  await expect(page.getByRole("heading", { name: "What brings you here?" })).toBeVisible({ timeout: 20_000 });
  const loaded = page.waitForResponse("**/api/listing-suggestions");
  await page.goto("/sell");
  await loaded;
  return calls;
}
const photos = (page: Page) => page.getByLabel(/^Photos/);
const condition = (page: Page) => page.getByLabel(/^Condition/);
const submit = (page: Page) => page.locator(".form-actions button[type=submit]");
const addPhoto = (page: Page, name = "desk") => photos(page).setInputFiles(`public/images/${name}.png`);
async function fillDetails(page: Page, title = "Study desk for the AI form test") {
  await page.getByLabel("Listing title").fill(title);
  await page.getByLabel(/^Price/).fill("20");
  await page.getByLabel(/^Dimensions/).fill("40 x 20 x 30 in");
  await page.getByLabel("Tell us about it").fill("A desk that checks the AI steps in the seller form.");
}
const published = (page: Page) => expect(page).toHaveURL(/\/listings\//, { timeout: 20_000 });
const buyerNote = "AI estimate: confirm condition with the seller";

test("suggestions only fill empty fields, and a double tap makes one call with small JPEG copies", async ({ page }) => {
  let send: (reply: Reply) => void = () => undefined;
  const calls = await openForm(page, () => new Promise<Reply>(resolve => { send = resolve; }));
  await expect(page.getByRole("button", { name: "Suggest details" })).toHaveCount(0);
  await addPhoto(page);
  expect(calls).toHaveLength(0); // Adding photos doesn't send anything.
  await page.getByRole("button", { name: "Suggest details" }).dblclick();
  await expect.poll(() => calls.length).toBe(1);
  await page.getByLabel("Listing title").fill("My own title");
  await page.getByLabel("Category").selectOption("Storage");
  send(suggestion("Good"));
  await expect(page.getByLabel("Tell us about it")).toHaveValue(bullets);
  await expect(page.getByLabel("Listing title")).toHaveValue("My own title");
  await expect(page.getByLabel("Category")).toHaveValue("Storage");
  await expect(condition(page)).toHaveValue("");
  await page.getByRole("button", { name: "Use this title" }).click();
  await expect(page.getByLabel("Listing title")).toHaveValue("Brown desk with two drawers");
  await page.waitForTimeout(300);
  expect(calls).toHaveLength(1);
  expect(Object.keys(calls[0])).toEqual(["listingId", "photos"]);
  const size = await page.evaluate(async data => {
    const image = new Image(); image.src = `data:image/jpeg;base64,${data}`; await image.decode();
    return [image.naturalWidth, image.naturalHeight, atob(data).length];
  }, calls[0].photos[0]);
  expect(calls[0].photos[0].startsWith("/9j/")).toBe(true); // JPEG
  expect(Math.max(size[0], size[1])).toBe(1200);
  expect(size[2]).toBeLessThanOrEqual(1024 * 1024);
});

for (const width of [375, 1280]) test(`suggestions are easy to read, copy and use at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openForm(page, () => suggestion("Good", ["Light scratches on the top", "Small chip on one corner"]));
  await addPhoto(page);
  await fillDetails(page, "My own title");
  await page.getByRole("button", { name: "Suggest details" }).click();
  const box = page.getByRole("status").filter({ hasText: "Suggested description" });
  // The seller already wrote a title and description, so only the category was added.
  await expect(box).toContainText("Added to your listing: category.");
  const text = box.getByText("• Brown wood-look finish");
  expect(await text.evaluate(element => (element as HTMLElement).innerText)).toBe(bullets); // Each point is on its own line.
  await expect(box.getByRole("listitem")).toHaveText(["Light scratches on the top", "Small chip on one corner"]);
  await expect(box).not.toContainText(";");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await box.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByText("Description copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(bullets);
  await box.getByRole("button", { name: "Use this description" }).click();
  await expect(page.getByLabel("Tell us about it")).toHaveValue(bullets);
  await expect(page.getByText("Added to your listing: category and description.")).toBeVisible();
  // Buyers see each point on its own line.
  await condition(page).selectOption("Good");
  await submit(page).click();
  await published(page);
  expect(await page.locator(".detail-description").evaluate(element => (element as HTMLElement).innerText.trim())).toBe(bullets);
});

test("choosing the AI estimate labels the listing, and new photos clear it", async ({ page }) => {
  const calls = await openForm(page, () => suggestion("Good"));
  await addPhoto(page);
  await fillDetails(page);
  await expect(condition(page).locator("option", { hasText: "AI estimate" })).toHaveCount(0);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await condition(page).selectOption("ai-estimate");
  await addPhoto(page, "chair");
  await expect(condition(page)).toHaveValue("");
  await expect(condition(page).locator("option", { hasText: "AI estimate" })).toHaveCount(0);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await condition(page).selectOption("ai-estimate");
  await submit(page).click();
  await published(page);
  expect(calls).toHaveLength(2); // Publishing reuses the result.
  await expect(page.locator(".detail-facts")).toContainText(buyerNote);
  await page.getByRole("link", { name: "Edit listing", exact: true }).click();
  await expect(condition(page)).toHaveValue("ai-estimate");
  await expect(condition(page).locator("option:checked")).toHaveText("Keep AI estimate (Good)");
  await condition(page).selectOption("Good");
  await submit(page).click();
  await expect(page.locator(".detail-facts")).not.toContainText(buyerNote);
});

test("estimates are always requested for the listing that gets saved", async ({ page }) => {
  const calls = await openForm(page, () => suggestion("Good"));
  const suggest = page.getByRole("button", { name: /^Suggest (details|again)$/ });
  await addPhoto(page);
  await fillDetails(page);
  await suggest.click();
  await expect(suggest).toHaveText("Suggest again");
  // A failed save keeps the same ID, so the estimate still matches when the seller tries again.
  await page.route("**/v0/b/**", route => route.fulfill({ status: 403, json: { error: { code: 403, message: "Test" } } }));
  await condition(page).selectOption("ai-estimate");
  await submit(page).click();
  await expect(page.locator(".inline-error")).toBeVisible();
  await page.unroute("**/v0/b/**");
  await submit(page).click();
  await published(page);
  const id = new URL(page.url()).pathname.split("/").pop();
  expect(calls.map(call => call.listingId)).toEqual([id]);
  // Editing uses the saved listing's ID.
  await page.getByRole("link", { name: "Edit listing", exact: true }).click();
  await addPhoto(page, "chair");
  await suggest.click();
  await expect.poll(() => calls.map(call => call.listingId)).toEqual([id, id]);
  // Each new listing gets its own ID, even without reloading the page.
  await page.getByRole("link", { name: "Sell furniture" }).click();
  await expect(page.getByRole("heading", { name: "Make room for something new." })).toBeVisible();
  await addPhoto(page);
  await suggest.click();
  await expect.poll(() => calls.length).toBe(3);
  expect(calls[2].listingId).not.toBe(id);
});

test("changing photos cancels the old request, and a late reply is ignored", async ({ page }) => {
  const replies: ((reply: Reply) => void)[] = [];
  await openForm(page, () => new Promise<Reply>(resolve => replies.push(resolve)));
  await addPhoto(page);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await expect.poll(() => replies.length).toBe(1);
  const cancelled = page.waitForEvent("requestfailed", request => request.url().includes("/api/listing-suggestions") && request.method() === "POST");
  await addPhoto(page, "chair");
  await cancelled;
  replies[0](suggestion("Good"));
  await page.waitForTimeout(500);
  await expect(page.getByLabel("Listing title")).toHaveValue("");
  await expect(condition(page).locator("option", { hasText: "AI estimate" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Suggest details" })).toBeEnabled();
});

for (const width of [375, 1280]) test(`a lower AI rating gives the seller a private note and never blocks publishing at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const calls = await openForm(page, () => suggestion("Fair", ["Stain on the seat"]));
  await addPhoto(page);
  await fillDetails(page);
  await condition(page).selectOption("Like new");
  await submit(page).click();
  const note = page.getByRole("alert").filter({ hasText: "Only you can see this." });
  await expect(note).toContainText("Stain on the seat");
  await expect(note).toBeFocused();
  await expect(page).toHaveURL(/\/sell$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // A different rating is compared again.
  await condition(page).selectOption("Good");
  await expect(submit(page)).toHaveText("Publish listing");
  await submit(page).click();
  await expect(submit(page)).toHaveText("Publish anyway");
  await page.keyboard.press("Tab");
  await submit(page).press("Enter");
  await published(page);
  expect(calls).toHaveLength(1);
  await expect(page.locator(".detail-facts")).toContainText("Good");
  await expect(page.locator(".detail-facts")).not.toContainText(buyerNote);
  await expect(page.getByText("Stain on the seat")).toHaveCount(0);
});

test("worse than Fair always needs the damage box, and can't be used as an estimate", async ({ page }) => {
  await openForm(page, () => suggestion("worse-than-fair", ["Broken leg"]));
  await addPhoto(page);
  await fillDetails(page);
  await page.getByLabel("Skip photo check").check();
  await page.getByRole("button", { name: "Suggest details" }).click();
  await expect(page.getByText("Suggested condition: worse than Fair")).toBeVisible();
  await expect(page.locator(".suggestions").getByRole("listitem")).toHaveText(["Broken leg"]);
  await expect(condition(page).locator("option", { hasText: "AI estimate" })).toHaveCount(0);
  await condition(page).selectOption("Fair");
  await submit(page).click();
  await expect(page).toHaveURL(/\/sell$/);
  await page.getByLabel("I’ve described all the damage in my listing.").check();
  await submit(page).click();
  await submit(page).filter({ hasText: "Publish anyway" }).click();
  await published(page);
});

test("the check before publishing shows no note when the rating matches or Claude can't tell", async ({ page }) => {
  const calls = await openForm(page, call => suggestion(call === 1 ? "Like new" : "cannot-tell", []));
  for (const title of ["Desk with a matching rating", "Desk Claude can't rate"]) {
    await page.goto("/sell");
    await page.waitForTimeout(1500);
    await addPhoto(page);
    await fillDetails(page, title);
    await condition(page).selectOption("Good");
    await submit(page).click();
    await published(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByText("verified", { exact: true })).toHaveCount(0);
  }
  expect(calls).toHaveLength(2);
});

test("skipping sends nothing, and mistakes are found before a paid call", async ({ page }) => {
  const calls = await openForm(page, () => suggestion("Fair"));
  await addPhoto(page);
  await fillDetails(page);
  await condition(page).selectOption("Good");
  await page.getByLabel("Listing title").fill("     x     "); // Long enough for the browser, but too short once trimmed.
  await submit(page).click();
  await expect(page.locator(".inline-error")).toContainText("title between 5 and 100");
  await page.getByLabel("Listing title").fill("Study desk without a check");
  await page.getByLabel("Skip photo check").check();
  await submit(page).click();
  await published(page);
  expect(calls).toHaveLength(0);
});

test("a failed check doesn't block publishing or call Claude again", async ({ page }) => {
  const calls = await openForm(page, () => ({ status: 503, body: { error: "AI suggestions aren't available right now. You can still fill in the form yourself." } }));
  await addPhoto(page);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await expect(page.getByText("AI suggestions aren't available right now.")).toBeVisible();
  await fillDetails(page);
  await condition(page).selectOption("Good");
  await submit(page).click();
  await published(page);
  expect(calls).toHaveLength(1);
});

test("the seller can skip a slow check, and publishing joins a call that's already running", async ({ page }) => {
  const calls = await openForm(page, () => new Promise<Reply>(() => undefined));
  await addPhoto(page);
  await fillDetails(page);
  await condition(page).selectOption("Good");
  await page.getByRole("button", { name: "Suggest details" }).click();
  await submit(page).click();
  await expect(submit(page)).toHaveText("Checking photos…");
  await expect(submit(page)).toBeDisabled();
  await expect(page.getByLabel("Listing title")).toBeDisabled();
  await page.getByRole("button", { name: "Skip photo check" }).click();
  await published(page);
  expect(calls).toHaveLength(1);
});

test("a check that takes over 15 seconds doesn't block publishing", async ({ page }) => {
  test.setTimeout(60_000);
  await openForm(page, () => new Promise<Reply>(() => undefined));
  await addPhoto(page);
  await fillDetails(page);
  await condition(page).selectOption("Good");
  const start = Date.now();
  await submit(page).click();
  await expect(page).toHaveURL(/\/listings\//, { timeout: 25_000 });
  expect(Date.now() - start).toBeGreaterThan(14_000);
});

test("leaving during the check doesn't publish the listing", async ({ page }) => {
  let send: (reply: Reply) => void = () => undefined;
  const calls = await openForm(page, () => new Promise<Reply>(resolve => { send = resolve; }));
  const title = `Cancelled desk ${Date.now()}`;
  await addPhoto(page);
  await fillDetails(page, title);
  await condition(page).selectOption("Good");
  await submit(page).click();
  await expect.poll(() => calls.length).toBe(1);
  await page.locator(".primary-nav, header").getByRole("link", { name: "Browse", exact: true }).first().click();
  await expect(page).toHaveURL(/\/browse/);
  send(suggestion("Good"));
  await page.waitForTimeout(2500);
  await expect(page).toHaveURL(/\/browse/);
  await expect(page.getByRole("heading", { name: title })).toHaveCount(0);
});

test("live updates don't erase edits, and the form locks if the item is reserved", async ({ page }) => {
  await openForm(page, () => suggestion("Good"));
  await addPhoto(page);
  await fillDetails(page);
  await condition(page).selectOption("Good");
  await submit(page).click();
  await published(page);
  const id = page.url().split("/").pop()!;
  const change = async (fields: Record<string, object>) => {
    const mask = Object.keys(fields).map(field => `updateMask.fieldPaths=${field}`).join("&");
    const response = await page.request.patch(`http://127.0.0.1:8080/v1/projects/demo-aggie-furniture-plus/databases/(default)/documents/listings/${id}?${mask}`, { headers: { Authorization: "Bearer owner" }, data: { fields } });
    expect(response.ok()).toBe(true);
  };
  await page.getByRole("link", { name: "Edit listing", exact: true }).click();
  await page.getByLabel("Listing title").fill("Unsaved title");
  await condition(page).selectOption("Fair");
  await change({ price: { integerValue: "33" } });
  await page.waitForTimeout(1000);
  await expect(page.getByLabel("Listing title")).toHaveValue("Unsaved title");
  await expect(condition(page)).toHaveValue("Fair");
  await change({ status: { stringValue: "reserved" } });
  await expect(condition(page)).toBeDisabled();
  await expect(condition(page)).toHaveValue("Good");
  await expect(page.getByLabel("Listing title")).toHaveValue("Unsaved title");
  await submit(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Unsaved title");
  await expect(page.locator(".detail-facts")).toContainText("Good");
});

/** Makes preparing photos take longer, so a test can act before anything is sent. */
const slowPhotos = (page: Page) => page.evaluate(() => {
  const original = window.createImageBitmap.bind(window) as (file: Blob) => Promise<ImageBitmap>;
  window.createImageBitmap = (async (file: Blob) => { await new Promise(resolve => setTimeout(resolve, 2000)); return original(file); }) as typeof window.createImageBitmap;
});

test("skipping while photos are being prepared sends nothing", async ({ page }) => {
  const calls = await openForm(page, () => suggestion("Fair"));
  await slowPhotos(page);
  await addPhoto(page);
  await fillDetails(page);
  await condition(page).selectOption("Good");
  await submit(page).click();
  await page.getByRole("button", { name: "Skip photo check" }).click();
  await published(page);
  await page.waitForTimeout(3000);
  expect(calls).toHaveLength(0);
});

test("leaving or changing photos while they're being prepared sends nothing", async ({ page }) => {
  const calls = await openForm(page, () => suggestion("Fair"));
  await slowPhotos(page);
  await addPhoto(page);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await addPhoto(page, "chair");
  await page.waitForTimeout(3000);
  expect(calls).toHaveLength(0);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await page.locator(".primary-nav, header").getByRole("link", { name: "Browse", exact: true }).first().click();
  await expect(page).toHaveURL(/\/browse/);
  await page.waitForTimeout(3000);
  expect(calls).toHaveLength(0);
});

test("a failed retry keeps the last result and its damage box", async ({ page }) => {
  let finish: (reply: Reply) => void = () => undefined;
  const calls = await openForm(page, call => call === 1 ? suggestion("worse-than-fair", ["Broken leg"]) : new Promise<Reply>(resolve => { finish = resolve; }));
  await addPhoto(page);
  await fillDetails(page);
  await condition(page).selectOption("Fair");
  await page.getByRole("button", { name: "Suggest details" }).click();
  const box = page.getByLabel("I’ve described all the damage in my listing.");
  await expect(box).toBeVisible();
  // The box is still required while the new call is running.
  await page.getByRole("button", { name: "Suggest again" }).click();
  await expect.poll(() => calls.length).toBe(2);
  await expect(box).toBeVisible();
  await submit(page).click();
  await expect(page).toHaveURL(/\/sell$/);
  finish({ status: 429, body: { error: "You've reached today's limit for AI suggestions. You can still fill in the form yourself." } });
  await expect(page.getByText("The last result is still shown below.")).toBeVisible();
  await expect(page.getByText("Suggested condition: worse than Fair")).toBeVisible();
  await expect(page.locator(".suggestions").getByRole("listitem")).toHaveText(["Broken leg"]);
  await submit(page).click();
  await expect(page).toHaveURL(/\/sell$/);
  await expect(box).toBeVisible();
  expect(calls).toHaveLength(2);
});

test("a new result clears the AI estimate, so the seller chooses again", async ({ page }) => {
  await openForm(page, call => suggestion(call === 1 ? "Good" : "Fair"));
  await addPhoto(page);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await condition(page).selectOption("ai-estimate");
  await page.getByRole("button", { name: "Suggest again" }).click();
  await expect(condition(page).locator("option", { hasText: "AI estimate (Fair)" })).toHaveCount(1);
  await expect(condition(page)).toHaveValue("");
});

test("a reply that arrives while publishing doesn't change the form", async ({ page }) => {
  let send: (reply: Reply) => void = () => undefined;
  await openForm(page, () => new Promise<Reply>(resolve => { send = resolve; }));
  await addPhoto(page);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await fillDetails(page);
  await condition(page).selectOption("Like new");
  await submit(page).click();
  await expect(submit(page)).toHaveText("Checking photos…");
  send(suggestion("Fair"));
  await expect(page.getByText("Only you can see this.")).toBeVisible();
  await expect(page.getByLabel("Category")).toHaveValue("Seating"); // Claude suggested Desks & tables.
  await expect(page.getByRole("button", { name: "Use this category" })).toBeVisible();
});

test("photos that can't be published don't use a paid call", async ({ page }) => {
  const calls = await openForm(page, () => suggestion("Good"));
  await photos(page).setInputFiles({ name: "large.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await page.getByRole("button", { name: "Suggest details" }).click();
  await expect(page.getByText("each under 5 MB")).toBeVisible();
  expect(calls).toHaveLength(0);
});

test("each AI feature can be turned off separately", async ({ page }) => {
  const calls = await openForm(page, () => ({ body: { photoProblem: "none", details: { title: "Brown desk with two drawers" }, condition: null } }), { details: true, condition: false });
  await addPhoto(page);
  await page.getByRole("button", { name: "Suggest details" }).click();
  await expect(page.getByLabel("Listing title")).toHaveValue("Brown desk with two drawers");
  await expect(page.getByLabel("Skip photo check")).toHaveCount(0);
  await expect(condition(page).locator("option", { hasText: "AI estimate" })).toHaveCount(0);
  await fillDetails(page);
  await condition(page).selectOption("Good");
  await submit(page).click();
  await published(page);
  expect(calls).toHaveLength(1);

  await page.unroute("**/api/listing-suggestions");
  await page.route("**/api/listing-suggestions", route => route.fulfill({ json: { details: false, condition: false } }));
  await page.goto("/sell");
  await page.waitForTimeout(1500);
  await addPhoto(page);
  await expect(page.getByRole("button", { name: /Suggest|Get AI estimate/ })).toHaveCount(0);
  await expect(page.getByLabel("Skip photo check")).toHaveCount(0);
});
