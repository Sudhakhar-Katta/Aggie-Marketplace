import { expect, test } from "@playwright/test";

// Opt-in, because preview mode has no example chats. Start `npm run dev:local`, then run:
//   E2E_EMULATORS=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 npx playwright test demo-exchanges.spec.ts --trace off
// Data is written straight to the local Firestore emulator, as the server-only demo loader would. Every non-local request is blocked.
test.skip(!process.env.E2E_EMULATORS, "Needs the local emulators (npm run dev:local).");

const documents = "http://127.0.0.1:8080/v1/projects/demo-aggie-furniture-plus/databases/(default)/documents";
type Value = string | number | boolean | Value[] | { [key: string]: Value };
const encode = (value: Value): object => typeof value === "string" ? { stringValue: value } : typeof value === "boolean" ? { booleanValue: value }
  : typeof value === "number" ? (Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value })
  : Array.isArray(value) ? { arrayValue: { values: value.map(encode) } } : { mapValue: { fields: fields(value) } };
const fields = (data: { [key: string]: Value }) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
/** Writes as the emulator's admin ("Bearer owner"), so the rules don't apply: only the server can write these. */
async function seed(path: string, data: { [key: string]: Value }) {
  const response = await fetch(`${documents}/${path}`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: fields(data) }) });
  expect(response.ok, await response.text()).toBe(true);
}

test("a sold demo listing shows in Browse marked Sold, and its example chat is read-only", async ({ page }) => {
  const run = crypto.randomUUID().slice(0, 8);
  const listing = (title: string, status: string) => ({ ownerId: "demo-seller", ownerName: "Jordan", title: `${title} ${run}`, description: "Fictional demo listing for the example chat test.",
    price: 30, category: "Desks & tables", condition: "Good", area: "Central Davis", dimensions: "40 x 20 x 30 in", imageUrls: ["/images/desk.png"], status, createdAt: Date.now(), hidden: false, reportCount: 0 });
  const now = Date.now();
  await seed(`listings/demo-sold-${run}`, listing("Demo sold desk", "sold"));
  await seed(`listings/plain-sold-${run}`, listing("Plain sold desk", "sold"));
  await seed(`listings/open-${run}`, listing("Open desk", "available"));
  await seed(`demoExchanges/demo-sold-${run}`, { listingId: `demo-sold-${run}`, buyerName: "Alex", sellerName: "Jordan", completedAt: now, messages: [
    { from: "buyer", text: "Hi! Is the desk still available?", createdAt: now - 3_000 },
    { from: "seller", text: "Yes! Could you pick it up Friday?", createdAt: now - 2_000 },
    { from: "buyer", text: "Friday works. See you at the MU.", createdAt: now - 1_000 },
  ] });

  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.fallback() : route.abort());
  await page.goto("/welcome?step=2");
  await page.getByLabel("Test account ID").fill(`buyer-${run}`);
  await page.getByRole("button", { name: "Sign in as a test student" }).click();
  await page.getByRole("heading", { name: "What should other students call you?" }).waitFor({ timeout: 20_000 });
  await page.getByLabel("First name").fill("Buyer");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What brings you here?" })).toBeVisible({ timeout: 20_000 });

  await page.goto("/browse");
  await page.getByRole("searchbox", { name: "Search furniture" }).fill(run);
  const card = (title: string) => page.locator(".listing-card", { hasText: `${title} ${run}` });
  await expect(card("Demo sold desk")).toBeVisible({ timeout: 20_000 });
  await expect(card("Demo sold desk").locator(".status-badge.is-sold")).toHaveText("Sold");
  await expect(card("Open desk")).toBeVisible();
  await expect(card("Open desk").locator(".status-badge.is-sold")).toHaveCount(0);
  await expect(card("Plain sold desk")).toHaveCount(0);

  await card("Demo sold desk").getByRole("link", { name: `Demo sold desk ${run}` }).click();
  await expect(page.getByRole("heading", { name: "Example exchange" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".detail-copy > .status-badge")).toBeVisible();
  await expect(page.getByText(/made-up conversation between demo users/)).toBeVisible();
  const messages = page.locator(".demo-exchange .message");
  await expect(messages).toHaveCount(3);
  await expect(messages.nth(0)).toContainText("Hi! Is the desk still available?");
  await expect(messages.nth(0)).toContainText("Alex (buyer)");
  await expect(messages.nth(1)).toContainText("Jordan (seller)");
  await expect(messages.nth(2)).toContainText("Friday works.");
  await expect(page.locator(".demo-exchange").locator("textarea, input, form, button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Message / })).toBeDisabled();
  // A sold listing without an example chat has no chat on its page.
  await page.goto(`/listings/plain-sold-${run}`);
  await expect(page.locator(".detail-copy > .status-badge")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Example exchange" })).toHaveCount(0);
});
