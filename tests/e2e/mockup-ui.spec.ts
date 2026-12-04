import { test, expect } from '@playwright/test';
import { sampleListings } from '../../src/lib/sample-data';
import { preferenceKey } from './preference-key';
import { startWithSampleListings } from './sample-preview';
import { closeFilters, openFilters } from './filters';

for (const width of [1440, 1024, 390]) test(`mockup layout, mode persistence and shortlist at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.goto('/discover');
  await expect(page.locator('.preference-card')).toHaveCount(2);
  const titles = await page.locator('.preference-card h2').allTextContents();
  const cards = await page.locator('.preference-card').all();
  if (width > 650) {
    const a = (await cards[0].boundingBox())!, b = (await cards[1].boundingBox())!;
    expect(Math.abs(a.y - b.y)).toBeLessThan(1);
    expect(Math.abs(a.width - b.width)).toBeLessThan(1);
    expect(Math.abs(a.height - b.height)).toBeLessThan(1);
  }
  const pair = (await page.locator('.preference-pair').boundingBox())!;
  const neither = (await page.getByRole('button', { name: 'Neither', exact: true }).boundingBox())!;
  expect(Math.abs(neither.x + neither.width / 2 - pair.x - pair.width / 2)).toBeLessThan(1);
  expect(neither.y).toBeGreaterThanOrEqual(pair.y + pair.height);
  // Filters sit in a bar above the pair (no side rail), so the pair gets the full width.
  const bar = (await page.locator('.filter-bar').boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(pair.y);
  if (width > 1100) {
    const toggle = (await page.locator('.discovery-modes').boundingBox())!;
    expect(toggle.x + toggle.width).toBeGreaterThan(pair.x + pair.width - 1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const photo of await page.locator('.comparison-workspace img').all()) {
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: `test-results/mockup-compare-${width}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Save A', exact: true }).click();
  await expect(page.locator('.discovery-shortlist li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await expect(page.locator('.swipe-stage .furniture-card')).toHaveCount(1);
  const dismiss = page.getByRole('button', { name: 'Dismiss notification' });
  if (await dismiss.isVisible()) await dismiss.click();
  await expect.poll(() => page.locator('.swipe-stage .furniture-card-photo img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await page.screenshot({ path: `test-results/mockup-swipe-${width}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  expect(await page.locator('.preference-card h2').allTextContents()).toEqual(titles);
  await page.locator('.discovery-shortlist').getByRole('button', { name: /Remove .* from shortlist/ }).click();
  await expect(page.locator('.discovery-shortlist li')).toHaveCount(0);
});

test('desktop Compare keeps the pair and Neither on screen; the Filters sheet never scrolls the page', async ({ page }) => {
  // The last step needs a pickup area with a single listing: South Davis, among the 8 sample listings.
  await startWithSampleListings(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/discover');
  await expect(page.locator('.preference-card')).toHaveCount(2);
  const neither = (await page.getByRole('button', { name: 'Neither', exact: true }).boundingBox())!;
  expect(neither.y + neither.height).toBeLessThan(768);
  const [a, b] = await page.locator('.preference-card').evaluateAll(cards => cards.map(card => card.getBoundingClientRect().height));
  expect(Math.abs(a - b)).toBeLessThan(1);
  // No scroll area inside the page: the filters are a sheet, not a bounded rail.
  await expect(page.locator('.discovery-filter')).toHaveCount(0);
  const sheet = await openFilters(page);
  const box = (await sheet.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(768);
  await sheet.getByLabel('Filter by pickup area').selectOption('South Davis');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await closeFilters(page);
  await expect(page.getByRole('button', { name: 'Remove filter: South Davis' })).toBeVisible();
  await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await expect(page.locator('.swipe-stage .furniture-location')).toContainText('South Davis');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Not enough furniture matches your filters yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove filter: South Davis' }).click();
  await page.getByRole('button', { name: 'Choose This: B', exact: true }).click();
  await expect(page.locator('.preference-status')).toContainText('1 comparisons learned.');
});

test('comparison trains once, neither preserves model and retry storage failure remains recoverable', async ({ page }) => {
  await page.goto('/discover');
  const key = await preferenceKey(page);
  const state = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
  await page.getByRole('button', { name: 'Choose This: A', exact: true }).dblclick();
  await expect(page.locator('.preference-status')).toContainText('1 comparisons learned.');
  const before = (await state()).state;
  await page.getByRole('button', { name: 'Neither', exact: true }).click();
  await expect(page.locator('.preference-status')).toContainText('Pair skipped.');
  expect((await state()).state).toEqual(before);
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('aggie-preferences')) throw new Error('Preference write unavailable');
      return setItem.call(this, key, value);
    };
  });
  await page.getByRole('button', { name: 'Choose This: B', exact: true }).click();
  await expect(page.locator('.comparison-workspace .inline-error')).toContainText('Preference write unavailable');
  expect((await state()).state).toEqual(before);
  await page.reload();
  await expect(page.locator('.preference-status')).toContainText('1 comparisons learned.');
  await page.getByRole('button', { name: 'Choose This: B', exact: true }).click();
  await expect(page.locator('.preference-status')).toContainText('2 comparisons learned.');
});

test('shared category, price, condition, location and reset filters constrain both modes', async ({ page }) => {
  // The 8 sample listings have one bed, one Good listing in North Davis and nothing in East Davis.
  await startWithSampleListings(page);
  await page.goto('/discover');
  let rail = await openFilters(page);
  await rail.getByRole('radio', { name: 'Beds', exact: true }).check();
  await expect(page.getByRole('heading', { name: 'Not enough furniture matches your filters yet' })).toBeVisible();
  await closeFilters(page);
  await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await expect(page.locator('.swipe-stage .comparison-category')).toHaveText('Beds');
  rail = await openFilters(page);
  await rail.getByLabel('Minimum price', { exact: true }).fill('100');
  await rail.getByLabel('Maximum price', { exact: true }).fill('20');
  await expect(page.getByRole('heading', { name: 'Check your price range' })).toBeVisible();
  await expect(page.locator('.swipe-stage')).toHaveCount(0);
  await rail.getByRole('button', { name: 'Reset all', exact: true }).click();
  await rail.getByLabel('Filter by condition').selectOption('Good');
  await rail.getByLabel('Filter by pickup area').selectOption('North Davis');
  await expect(page.locator('.swipe-stage .furniture-location')).toContainText('North Davis');
  await expect(page.locator('.swipe-stage .condition-badge')).toHaveText('Good');
  expect(await rail.getByLabel('Filter by pickup area').locator('option').allTextContents()).not.toContain('East Davis');
  await closeFilters(page);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove filter: Good condition' })).toBeVisible();
  await expect(page.locator('.preference-card')).toHaveCount(0);
});

test('swipe decisions, undo, reload, keyboard and failed save use existing persistence', async ({ page }) => {
  await page.goto('/discover');
  await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  const card = page.locator('.swipe-stage .furniture-card');
  const first = await card.locator('h2').innerText();
  await page.getByRole('button', { name: 'Like and save', exact: true }).click();
  await expect(page.locator('.discovery-shortlist li')).toHaveCount(1);
  await expect(card.locator('h2')).not.toHaveText(first);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(card.locator('h2')).toHaveText(first);
  const region = page.getByRole('region', { name: /Discover furniture. Left arrow/ });
  await region.focus(); await page.keyboard.press('ArrowLeft');
  await expect(card.locator('h2')).not.toHaveText(first);
  await page.reload(); await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await expect(card.locator('h2')).not.toHaveText(first);
  const current = await card.locator('h2').innerText();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('Saved write unavailable'); }; });
  await page.getByRole('button', { name: 'Like and save', exact: true }).click();
  await expect(page.locator('.discovery-content .inline-error')).toContainText('Saved write unavailable');
  await expect(card.locator('h2')).toHaveText(current);
  await expect(page.locator('.discovery-shortlist li')).toHaveCount(0);
});

test('mobile filter drawer traps and restores focus; typing does not submit a decision', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/discover');
  const trigger = page.getByRole('button', { name: /^Filters/ });
  await trigger.click();
  const drawer = page.getByRole('dialog', { name: 'Furniture filters' });
  await expect(drawer).toBeVisible();
  const first = drawer.getByRole('button', { name: 'Reset all', exact: true });
  await expect(first).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(drawer.getByRole('button', { name: 'Show furniture' })).toBeFocused();
  await drawer.getByLabel('Minimum price').fill('1');
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(key => localStorage.getItem(key), await preferenceKey(page))).toBeNull();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('photo navigation remains separate from comparison and swipe gestures', async ({ page }) => {
  const listings = sampleListings.map(i => ({ ...i, id: `mockup-${i.id}`, imageUrls: [i.imageUrls[0], '/images/desk.png'] }));
  await page.addInitScript(items => localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings: items, saved: [], skipped: [], blocked: [], conversations: [] })), listings);
  await page.goto('/discover');
  await page.getByRole('button', { name: 'Next photo for A', exact: true }).click();
  await expect(page.getByLabel('Current photo for A')).toHaveText('2 / 2');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.preference-status')).toContainText('0 comparisons learned.');
  await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  const title = await page.locator('.swipe-stage h2').innerText();
  const image = (await page.locator('.swipe-stage .furniture-card-photo').boundingBox())!;
  await page.mouse.move(image.x + image.width / 2, image.y + image.height / 2);
  await page.mouse.down(); await page.mouse.move(image.x + image.width / 2 + 150, image.y + image.height / 2, { steps: 12 }); await page.mouse.up();
  await expect(page.locator('.swipe-stage h2')).not.toHaveText(title);
  await expect(page.locator('.discovery-shortlist li')).toHaveCount(1);
});
