import { test, expect } from '@playwright/test';
import { startWithSampleListings } from './sample-preview';
for (const width of [375,768,1280]) test(`comparison learning persists and fits ${width}px`, async ({ page }) => {
  await page.setViewportSize({width,height:900});
  await page.goto('/discover');
  await page.getByRole('button',{name:'Compare'}).click();
  await expect(page.locator('.preference-card')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Save A',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'0 comparisons learned.'})).toBeVisible();
  await page.getByRole('button',{name:'Choose This: A',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'1 comparisons learned.'})).toBeVisible();
  await page.getByRole('button',{name:'Neither',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Pair skipped.'})).toContainText('1 comparisons learned.');
  await page.reload(); await page.getByRole('button',{name:'Compare'}).click();
  await expect(page.getByRole('status').filter({hasText:'1 comparisons learned.'})).toBeVisible();
  const region=page.getByRole('region',{name:/Compare furniture/}); await region.focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('status').filter({hasText:'2 comparisons learned.'})).toBeVisible();
  if (width <= 1100) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByLabel('Maximum price', {exact: true}).fill('0');
  if (width <= 1100) await page.getByRole('button', { name: 'Show furniture', exact: true }).click();
  // Only the free bookcase is left, and Compare needs two listings.
  await expect(page.getByRole('heading', { name: 'Not enough furniture matches your filters yet' })).toBeVisible();
  await expect(page.getByRole('button',{name:'Load another pair'})).toBeDisabled();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(page.locator('.preference-card')).toHaveCount(2);
});

test('Compare shows same-category pairs first, then mixes categories, repeats a pair instead of stopping, and needs two listings', async ({ page }) => {
  // Small enough to run out of pairs: the 8 sample listings.
  await startWithSampleListings(page);
  await page.goto('/discover');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const cards = page.locator('.preference-card'), titles = page.locator('.preference-card h2');
  const categories = () => page.locator('.preference-card .comparison-category').allTextContents();
  let shown: string[] = [];
  // Waits for the next pair: the pair just answered never comes straight back while another pair exists.
  const nextPair = async () => {
    await expect(cards).toHaveCount(2);
    if (shown.length) await expect(titles).not.toHaveText(shown);
    shown = await titles.allTextContents();
    return categories();
  };
  // The sample listings hold exactly three same-category pairs. They all come before any mixed pair.
  const sameCategory: string[] = [];
  for (let i = 0; i < 3; i++) {
    const pair = await nextPair();
    expect(pair).toHaveLength(2);
    expect(pair[0]).toBe(pair[1]);
    sameCategory.push(pair[0]);
    await page.getByRole('button', { name: 'Neither', exact: true }).click();
  }
  expect(sameCategory.sort()).toEqual(['Desks & tables', 'Seating', 'Storage']);
  // With those used up, Compare mixes categories instead of stopping.
  const mixed = await nextPair();
  expect(mixed[0]).not.toBe(mixed[1]);
  await expect(page.locator('.preference-status')).toContainText(`${mixed[0]} vs ${mixed[1]}`);
  // Seating has one pair and it was answered above, so it comes back marked as a repeat.
  await page.getByRole('radio', { name: 'Seating', exact: true }).check();
  await expect(page.getByText('seen this pair before')).toBeVisible();
  await expect(cards).toHaveCount(2);
  expect(await categories()).toEqual(['Seating', 'Seating']);
  // One Lighting listing is not enough to compare.
  await page.getByRole('radio', { name: 'Lighting', exact: true }).check();
  await expect(page.getByRole('heading', { name: 'Not enough furniture matches your filters yet' })).toBeVisible();
  await expect(cards).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load another pair' })).toBeDisabled();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'All furniture', exact: true })).toBeChecked();
  await expect(cards).toHaveCount(2);
});
