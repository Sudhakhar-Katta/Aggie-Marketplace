import { test, expect } from '@playwright/test';
import { sampleListings } from '../../src/lib/sample-data';

test('missing photos retain listing facts, currency, details and independent save behavior', async ({ page }) => {
  const items = sampleListings.filter(item => item.category === 'Seating').map((item, index) => ({
    ...item,
    id: `card-${item.id}`,
    price: index ? 12.5 : 0,
    imageUrls: index ? ['/images/chair.png', '/images/desk.png'] : [],
    dimensions: index ? item.dimensions : '',
  }));
  await page.addInitScript(listings => localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings, saved: [], skipped: [], blocked: [], conversations: [] })), items);
  await page.goto('/discover');
  await expect(page.locator('.preference-card')).toHaveCount(2);
  const empty = page.locator('.preference-card').filter({ has: page.getByRole('heading', { name: items[0].title, exact: true }) });
  await expect(empty.locator('.furniture-card-photo img')).toHaveAttribute('src', /\/images\/furniture-placeholder\.svg$/);
  await expect(empty.locator('.furniture-card-title strong')).toHaveText('Free');
  await expect(empty.getByText('Dimensions not provided', { exact: true })).toBeVisible();
  await expect(empty.locator('.condition-badge')).toHaveText(items[0].condition);
  await expect(empty.locator('.furniture-location')).toContainText(items[0].area);
  await expect(empty.getByRole('link', { name: /View details/ })).toHaveAttribute('href', `/listings/${items[0].id}`);
  await expect(empty.locator('.furniture-photo-controls')).toHaveCount(0);
  await expect(page.locator('.preference-card .furniture-card-title strong').filter({ hasText: '$12.50' })).toHaveCount(1);
  await empty.getByRole('button', { name: /^Save [AB]$/ }).click();
  await expect(empty.getByRole('button', { name: /^Unsave [AB]$/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.preference-status')).toContainText('0 comparisons learned.');
  await expect(page.locator('.discovery-shortlist li')).toHaveCount(1);
  await empty.screenshot({ path: 'test-results/furniture-card-empty.png' });
});

test('card appearance remains intact without the Discover page styling wrapper', async ({ page }) => {
  await page.goto('/discover');
  await expect(page.locator('.preference-card')).toHaveCount(2);
  await page.locator('.mockup-discovery').evaluate(element => element.classList.remove('mockup-discovery'));
  const card = page.locator('.preference-card').first();
  await expect(card).toHaveCSS('border-radius', '20px');
  await expect(card).toHaveCSS('padding', '0px');
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(card.locator('h2')).toHaveCSS('font-size', '18px');
  await expect(card.locator('.furniture-card-title strong')).toHaveCSS('color', 'rgb(32, 58, 79)');
  await expect(card.locator('.furniture-card-copy p').first()).toHaveCSS('font-size', '14px');
  await expect(card.locator('.furniture-card-photo img')).toHaveCSS('object-fit', 'cover');
  await card.screenshot({ path: 'test-results/furniture-card-standalone.png' });
});
