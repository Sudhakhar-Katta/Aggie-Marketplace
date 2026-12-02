import { test, expect, type Page } from '@playwright/test';
import { sampleListings } from '../../src/lib/sample-data';

// Each fixture's extra photos come from the next two sample listings, counted from its place in the full list.
// Counting from its place in the filtered list gave the last two fixtures their own photo twice.
const fixtures = sampleListings.filter(item => item.category !== 'Lighting' && item.category !== 'Beds').map((item, index) => ({ ...item, id: `photos-${index}`, price: 10 + index * 10, imageUrls: [0, 1, 2].map(step => sampleListings[(sampleListings.indexOf(item) + step) % 8].imageUrls[0]) }));
async function seed(page: Page) {
  await page.addInitScript(listings => localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings, saved: [], skipped: [], blocked: [], conversations: [] })), fixtures);
  await page.goto('/discover'); await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await expect(page.locator('.swipe-stage .furniture-card h2')).toHaveText(fixtures[0].title);
}

test('seller gallery preserves upload order, enlarges accessibly, and sticky save opens the next listing at the top', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  const gallery = page.locator('.seller-gallery');
  await expect(gallery.locator('img')).toHaveCount(2);
  await expect(gallery.locator('img').first()).toHaveAttribute('src', /desk.png/);
  await expect(gallery.locator('img').nth(1)).toHaveAttribute('src', /chair.png/);
  await expect(gallery.locator('img').first()).toHaveCSS('object-fit', 'contain');
  await page.getByRole('link', { name: /More seller photos/ }).click();
  await expect(page.getByRole('region', { name: 'Listing actions', exact: true })).toBeVisible();
  const photo = gallery.getByRole('button').first();
  await photo.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close enlarged photo' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close enlarged photo' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(photo).toBeFocused();
  await expect(page.locator('.swipe-stage .furniture-card h2')).toHaveText(fixtures[0].title);
  // Browsing farther down hides the original actions again after focus return.
  await page.mouse.wheel(0, 500);
  await expect(page.getByRole('region', { name: 'Listing actions', exact: true })).toBeVisible();
  await page.getByRole('region', { name: 'Listing actions', exact: true }).getByRole('button', { name: 'Like and save', exact: true }).click();
  await expect(page.locator('.discovery-shortlist li a span')).toContainText(fixtures[0].title);
  // Saving Seating correctly recommends the other eligible Seating listing next.
  await expect(page.locator('.swipe-stage .furniture-card h2')).toHaveText(fixtures[2].title);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('.seller-gallery img').first()).toHaveAttribute('src', /nightstand.png/);
  await expect(page.getByRole('region', { name: 'Listing actions', exact: true })).toHaveCount(0);
  await expect(page.locator('.swipe-card-motion')).toHaveCSS('opacity', '1');
  await expect.poll(() => page.locator('.swipe-stage .furniture-card-photo img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await page.screenshot({ path: 'test-results/swipe-seller-gallery-desktop.png', fullPage: true });
});

test('failed sticky save preserves the listing, photos and scroll position', async ({ page }) => {
  await seed(page);
  await page.getByRole('link', { name: /More seller photos/ }).click();
  const sticky = page.getByRole('region', { name: 'Listing actions', exact: true });
  await expect(sticky).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 1050, behavior: 'instant' }));
  const position = await page.evaluate(() => scrollY);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('Photo decision write failed'); }; });
  await sticky.getByRole('button', { name: 'Like and save', exact: true }).click();
  await expect(sticky.getByRole('alert')).toContainText('Photo decision write failed');
  await expect(page.locator('.swipe-stage .furniture-card h2')).toHaveText(fixtures[0].title);
  await expect(page.locator('.seller-gallery img').first()).toHaveAttribute('src', /desk.png/);
  await expect(page.locator('.discovery-shortlist li')).toHaveCount(0);
  expect(Math.abs(await page.evaluate(() => scrollY) - position)).toBeLessThan(2);
});

test('gallery hides for a single photo and broken seller photos use the shared fallback', async ({ page }) => {
  await page.goto('/discover'); await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await expect(page.locator('.swipe-card-motion')).toBeVisible();
  await expect(page.locator('.seller-gallery')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /More seller photos/ })).toHaveCount(0);
  await page.addInitScript(listings => localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings, saved: [], skipped: [] })), fixtures);
  await page.reload(); await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await page.locator('.seller-gallery img').first().evaluate(image => image.dispatchEvent(new Event('error')));
  await expect(page.locator('.seller-gallery img').first()).toHaveAttribute('src', /furniture-placeholder/);
});

test('comparison thumbnails, bookmark, pick and skip are independent and reset for the next pair', async ({ page }) => {
  await seed(page);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const cards = page.locator('.preference-card');
  await expect(cards).toHaveCount(2);
  const a = cards.nth(0), b = cards.nth(1);
  const originalA = await a.locator('.furniture-card-photo img').getAttribute('src');
  const originalB = await b.locator('.furniture-card-photo img').getAttribute('src');
  await a.getByRole('button', { name: 'View photo 2 for A', exact: true }).click();
  await expect(a.locator('.furniture-card-photo img')).not.toHaveAttribute('src', originalA!);
  await expect(b.locator('.furniture-card-photo img')).toHaveAttribute('src', originalB!);
  const secondA = await a.locator('.furniture-card-photo img').getAttribute('src');
  await b.getByRole('button', { name: 'View photo 3 for B', exact: true }).click();
  await expect(b.locator('.furniture-card-photo img')).not.toHaveAttribute('src', originalB!);
  await expect(a.locator('.furniture-card-photo img')).toHaveAttribute('src', secondA!);
  await a.getByRole('button', { name: 'Save A', exact: true }).click();
  await expect(a.getByRole('button', { name: 'Unsave A', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.preference-status')).toContainText('0 comparisons learned.');
  await expect(a.getByRole('button', { name: 'View photo 2 for A', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await a.getByRole('button', { name: 'Choose This: A', exact: true }).click();
  await expect(page.locator('.preference-status')).toContainText('1 comparisons learned.');
  for (const side of ['A', 'B']) await expect(page.getByRole('button', { name: `View photo 1 for ${side}`, exact: true })).toHaveAttribute('aria-pressed', 'true');
  const storedBeforeSkip = await page.evaluate(() => JSON.parse(localStorage.getItem('aggie-preview-v1')!).saved);
  await page.getByRole('button', { name: 'Neither', exact: true }).click();
  await expect(page.locator('.preference-status')).toContainText('1 comparisons learned.');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aggie-preview-v1')!).saved)).toEqual(storedBeforeSkip);
  await expect(page.locator('.preference-status')).toContainText('Preferences unchanged.');
});

for (const [width, height] of [[1440, 900], [1366, 768], [375, 900]]) test(`photo workspace and comparison fit ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await seed(page);
  await expect(page.locator('.swipe-card-motion')).toHaveCSS('opacity', '1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const photos = await page.locator('.seller-photo').all();
  const first = await photos[0].boundingBox(), second = await photos[1].boundingBox();
  if (width > 1000) expect(first!.y).toBe(second!.y);
  else expect(second!.y).toBeGreaterThan(first!.y);
  if (width > 1000) {
    const controls = await page.locator('.swipe-action').first().boundingBox();
    expect(controls!.y + controls!.height).toBeLessThan(height);
  }
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.locator('.preference-card')).toHaveCount(2);
  await expect(page.locator('.preference-card').first()).toHaveCSS('opacity', '1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const actions = await page.locator('.preference-card .furniture-card-actions').all();
  const a = await actions[0].boundingBox(), b = await actions[1].boundingBox();
  if (width > 1000) {
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
    expect(a!.height).toBeGreaterThanOrEqual(44);
    const skip = await page.getByRole('button', { name: 'Neither', exact: true }).boundingBox();
    expect(skip!.height).toBeGreaterThanOrEqual(44);
  }
  await expect.poll(() => page.locator('.preference-card .furniture-card-photo img').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await page.screenshot({ path: `test-results/compare-photos-${width}.png`, fullPage: true });
});

test('narrow reduced-motion gallery keeps vertical scrolling separate from decisions', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  await page.mouse.wheel(0, 650);
  await expect(page.locator('.swipe-stage .furniture-card h2')).toHaveText(fixtures[0].title);
  await page.getByRole('link', { name: /More seller photos/ }).click();
  const sticky = page.getByRole('region', { name: 'Listing actions', exact: true });
  await expect(sticky).toBeVisible();
  const mobileNav = await page.getByRole('navigation', { name: 'Mobile navigation' }).boundingBox();
  const row = await sticky.boundingBox();
  expect(row!.y + row!.height).toBeLessThan(mobileNav!.y);
  await sticky.getByRole('button', { name: 'Pass', exact: true }).click();
  await expect(page.locator('.swipe-stage .furniture-card h2')).toHaveText(fixtures[1].title);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});
