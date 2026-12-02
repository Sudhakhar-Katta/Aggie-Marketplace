import { test, expect, type Page } from '@playwright/test';
import { sampleListings } from '../../src/lib/sample-data';

const screens = [
  { name: 'Browse', route: '/browse', mode: null },
  { name: 'Saved', route: '/saved', mode: null },
  { name: 'Swipe', route: '/discover', mode: 'Swipe' },
  { name: 'Compare', route: '/discover', mode: 'Compare' },
];

// Only the filter panel on screen. While Browse loads on the dev server, the page briefly also holds a
// second, hidden copy of itself (the server's streamed HTML, which React drops within about 300ms).
const filterPanel = (page: Page) => page.locator('.filter-controls').filter({ visible: true });

for (const width of [1440, 390]) {
  test(`filter design is consistent on every screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    let reference: unknown;
    // Saved hides its controls while empty, so give it something saved.
    await page.addInitScript(listings => localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings, saved: [listings[0].id], skipped: [], blocked: [], conversations: [] })), sampleListings);
    for (const screen of screens) {
      await page.goto(screen.route);
      if (screen.mode) await page.getByRole('button', { name: screen.mode, exact: true }).click();
      if (width < 1101 || screen.name === 'Saved') await page.getByRole('button', { name: /^Filters/ }).click();
      const controls = filterPanel(page);
      await expect(controls.getByRole('radio', { name: 'All furniture', exact: true })).toBeVisible();
      await expect(controls.getByLabel('Filter by condition')).toBeVisible();
      const signature = await controls.evaluate(element => {
        const style = (selector: string, property: string) => getComputedStyle(element.querySelector(selector)!).getPropertyValue(property);
        return {
          heading: style('h2', 'font-size'), legend: style('legend', 'font-size'),
          radio: style('.radio-row', 'font-size'), spacing: style('fieldset', 'margin-bottom'),
          price: style('.price-input', 'border-color'), select: style('select', 'font-size'),
          radius: style('.price-input', 'border-radius'),
          categories: [...element.querySelectorAll('.radio-row')].map(label => label.textContent),
          conditions: [...element.querySelectorAll('select[aria-label="Filter by condition"] option')].map(option => option.textContent),
          areas: [...element.querySelectorAll('select[aria-label="Filter by pickup area"] option')].map(option => option.textContent),
        };
      });
      if (!reference) reference = signature;
      expect(signature).toEqual(reference);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/shared-filters-${screen.name.toLowerCase()}-${width}.png`, fullPage: true });
    }
  });

  for (const screen of screens) test(`${screen.name} combines and resets shared filters at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.addInitScript(({ listings, saveAll }) => localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings, saved: saveAll ? listings.map(item => item.id) : [], skipped: [], blocked: [], conversations: [] })), { listings: sampleListings, saveAll: screen.name === 'Saved' });
    await page.goto(screen.route);
    if (screen.mode) await page.getByRole('button', { name: screen.mode, exact: true }).click();
    if (width < 1101 || screen.name === 'Saved') await page.getByRole('button', { name: /^Filters/ }).click();
    const controls = filterPanel(page);
    await controls.getByRole('radio', { name: 'Seating', exact: true }).check();
    await controls.getByLabel('Maximum price', { exact: true }).fill('50');
    await controls.getByLabel('Filter by condition').selectOption('Like new');
    await controls.getByLabel('Filter by pickup area').selectOption('West Davis');
    if (width < 1101 && screen.mode) await page.getByRole('button', { name: 'Show furniture', exact: true }).click();
    if (screen.name === 'Compare') {
      await expect(page.locator('.preference-card')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Choose This:/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Neither', exact: true })).toHaveCount(0);
    } else {
      const cards = page.locator(screen.name === 'Swipe' ? '.swipe-stage .furniture-card' : '.listing-card');
      await expect(cards).toHaveCount(1);
      await expect(cards).toContainText('Everyday reading chair');
    }
    if (width < 1101 && screen.mode) await page.getByRole('button', { name: /^Filters/ }).click();
    await controls.getByRole('button', { name: 'Reset all', exact: true }).click();
    await expect(controls.getByLabel('Filter by condition')).toHaveValue('');
    await expect(controls.getByLabel('Filter by pickup area')).toHaveValue('');
    await expect(controls.getByLabel('Maximum price', { exact: true })).toHaveValue('');
    await controls.getByLabel('Maximum price', { exact: true }).fill('-1');
    await expect(controls.getByRole('alert')).toContainText('Enter a price');
    if (screen.mode) {
      await expect(page.locator('.preference-card')).toHaveCount(0);
      await expect(page.locator('.swipe-stage .furniture-card')).toHaveCount(0);
    } else await expect(page.locator('.listing-card')).toHaveCount(0);
    await controls.getByRole('button', { name: 'Reset all', exact: true }).click();
    if (screen.name === 'Compare') await expect(page.locator('.preference-card')).toHaveCount(2);
    else if (screen.name === 'Swipe') await expect(page.locator('.swipe-stage .furniture-card')).toHaveCount(1);
    else await expect(page.locator('.listing-card')).toHaveCount(8);
  });
}
