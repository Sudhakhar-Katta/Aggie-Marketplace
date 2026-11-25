import { test, expect } from '@playwright/test';

test('Discover filters, explicit sorting, saved preference ranking and shortlist order', async ({ page }) => {
  await page.goto('/discover');
  await page.getByLabel('Category', { exact: true }).selectOption('Seating');
  await expect(page.locator('.discover-facts')).toContainText('Seating');
  await page.getByLabel('Max price ($)', { exact: true }).fill('0');
  await expect(page.locator('.discover-card')).toHaveCount(0);
  await page.getByLabel('Max price ($)', { exact: true }).fill('200');
  await page.getByLabel('Condition', { exact: true }).selectOption('Good');
  await expect(page.locator('.discover-facts')).toContainText('Good');
  await page.getByLabel('Category', { exact: true }).selectOption('All furniture');
  await page.getByLabel('Condition', { exact: true }).selectOption('');
  await page.getByLabel('Max price ($)', { exact: true }).fill('');
  await page.getByLabel('Sort by', { exact: true }).selectOption('price-desc');
  const title = await page.locator('.discover-card h2').innerText();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.discover-shortlist li h3').first()).toHaveText(title);
  const second = await page.locator('.discover-card h2').innerText();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.discover-shortlist li h3').first()).toHaveText(second);
  await page.reload();
  await expect(page.locator('.discover-shortlist li h3').first()).toHaveText(second);
  await expect(page.locator('.discover-card .discover-facts')).toContainText('Seating');
  await page.getByLabel('Sort by', { exact: true }).selectOption('price-asc');
  await expect(page.locator('.discover-card .detail-price')).toHaveText('Free');
  await page.getByLabel('Sort by', { exact: true }).selectOption('newest');
  const data = await page.evaluate(() => JSON.parse(localStorage.getItem('aggie-preview-v1')!));
  const expected = data.listings.filter((i: { status: string; id: string }) => i.status === 'available' && !data.saved.includes(i.id)).sort((a: {createdAt: number}, b: {createdAt: number}) => b.createdAt - a.createdAt)[0];
  await expect(page.locator('.discover-card h2')).toHaveText(expected.title);
  await page.getByLabel('Pickup area', { exact: true }).selectOption('West Davis');
  await expect(page.locator('.discover-facts')).toContainText('West Davis');
});

test('Discover undo reverses only the last decision and respects changed filters', async ({ page }) => {
  await page.goto('/discover');
  const first = await page.locator('.discover-card h2').innerText();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.discover-feedback')).toContainText('Saved');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.discover-card h2')).toHaveText(first);
  await expect(page.locator('.discover-shortlist li')).toHaveCount(0);
  await page.getByRole('button', { name: 'Pass', exact: true }).click();
  await expect(page.locator('.discover-feedback')).toContainText('Passed');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.discover-card h2')).toHaveText(first);
  await page.getByRole('button', { name: 'Pass', exact: true }).click();
  await page.reload();
  await expect(page.locator('.discover-card h2')).not.toHaveText(first);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByLabel('Category', { exact: true }).selectOption('Beds');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.discover-shortlist li')).toHaveCount(0);
  await expect(page.locator('.discover-facts')).toContainText('Beds');
});

test('failed preview writes leave the deck and shortlist unchanged; retry works', async ({ page }) => {
  await page.goto('/discover');
  const first = await page.locator('.discover-card h2').innerText();
  await page.evaluate(() => { const original = Storage.prototype.setItem; (window as unknown as {restoreStorage: () => void}).restoreStorage = () => { Storage.prototype.setItem = original; }; Storage.prototype.setItem = () => { throw new Error('Storage unavailable'); }; });
  for (const name of ['Save', 'Pass']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('.inline-error[role=alert]')).toContainText('Storage unavailable');
    await expect(page.locator('.discover-card h2')).toHaveText(first);
    await expect(page.locator('.discover-shortlist li')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  }
  await page.evaluate(() => (window as unknown as {restoreStorage: () => void}).restoreStorage());
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.discover-shortlist li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.locator('.preference-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await expect(page.locator('.discover-shortlist li')).toHaveCount(1);
});

for (const [width, height] of [[1440, 900], [1366, 768], [375, 900]]) test(`Discover workspace fits ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto('/discover');
  await expect(page.locator('.discover-card')).toHaveCSS('opacity', '1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (width > 1000) {
    const controls = await page.locator('.discover-controls').boundingBox();
    expect(controls!.y + controls!.height).toBeLessThan(height);
    expect(await page.locator('.discover-card-copy').evaluate(e => e.scrollHeight <= e.clientHeight)).toBe(true);
  }
  if (width === 1440) {
    const instructions = await page.locator('.discover-layout .discover-instructions').boundingBox();
    expect(instructions!.y + instructions!.height).toBeLessThan(height);
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('.discover-shortlist li')).toHaveCount(3);
    await expect(page.locator('.discover-card')).toHaveCSS('opacity', '1');
    await expect.poll(() => page.locator('.discover-card img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    const panel = await page.locator('.discover-shortlist').boundingBox();
    expect(panel!.y + panel!.height).toBeLessThan(height);
    await page.screenshot({ path: 'test-results/discover-workspace-saved-1440.png', fullPage: true });
  }
  await page.screenshot({ path: `test-results/discover-workspace-${width}.png`, fullPage: true });
});


test('Undo keeps earlier saves, and failed undo can be retried', async ({ page }) => {
  await page.goto('/discover');
  const first = await page.locator('.discover-card h2').innerText();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const second = await page.locator('.discover-card h2').innerText();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.discover-shortlist li')).toHaveCount(2);
  await page.evaluate(() => { const original = Storage.prototype.setItem; (window as unknown as {restoreStorage: () => void}).restoreStorage = () => { Storage.prototype.setItem = original; }; Storage.prototype.setItem = () => { throw new Error('Undo storage unavailable'); }; });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.inline-error[role=alert]')).toContainText('Undo storage unavailable');
  await expect(page.locator('.discover-shortlist li')).toHaveCount(2);
  await page.evaluate(() => (window as unknown as {restoreStorage: () => void}).restoreStorage());
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.discover-card h2')).toHaveText(second);
  await expect(page.locator('.discover-shortlist li')).toHaveCount(1);
  await expect(page.locator('.discover-shortlist li h3')).toHaveText(first);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
});
