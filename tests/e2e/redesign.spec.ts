import { test, expect } from '@playwright/test';
import { preferenceKey } from './preference-key';
import { previewBrowseCount } from './sample-preview';

for (const width of [375, 768, 1280]) test(`redesign pages and comparison at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 960 });
  async function inspect(name: string) {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/redesign-${name}-${width}.png`, fullPage: true });
  }
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 246, 243)'); // DESIGN.md canvas
  await inspect('home');
  await page.goto('/discover'); await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await expect(page.locator('.swipe-card-motion')).toHaveCSS('opacity', '1');
  await inspect('swipe');
  await page.getByRole('navigation', { name: width < 768 ? 'Mobile navigation' : 'Main navigation', exact: true }).getByRole('link', { name: 'Browse', exact: true }).click();
  await expect(page.locator('.listing-card')).toHaveCount(previewBrowseCount);
  // A whole title, because several sample listings mention "solid wood".
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill('Solid wood study desk');
  await expect(page.locator('.listing-card')).toHaveCount(1);
  await inspect('discover-grid');
  await page.goto('/discover'); await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.locator('.preference-card')).toHaveCount(2);
  const cards = await page.locator('.preference-card').all();
  const a = await cards[0].boundingBox(), b = await cards[1].boundingBox();
  expect(Math.abs(a!.width - b!.width)).toBeLessThan(2);
  // Direction C keeps the pair side by side at every width so both Choose buttons stay above the tab bar.
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
  await inspect('compare');
  await page.goto('/saved'); await inspect('saved-empty');
  await page.goto('/listings/sample-1');
  await expect(page.getByRole('button', { name: 'Message seller', exact: true })).toBeEnabled();
  await expect(page.locator('.detail-photo')).toHaveCSS('object-fit', 'contain');
  await inspect('detail');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.goto('/saved'); await expect(page.locator('.listing-card')).toHaveCount(1); await inspect('saved');
  await page.goto('/sell'); await inspect('create-listing');
  await page.goto('/profile'); await inspect('profile');
  await page.goto('/inbox'); await inspect('inbox-empty');
  await page.goto('/listings/sample-1'); await page.getByRole('button', { name: 'Message seller', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Hello! Is a campus pickup possible?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('log')).toContainText('Hello! Is a campus pickup possible?'); await inspect('chat');
});

test('comparison error recovery, photo fallback, focus and narrow layouts', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto('/discover'); await page.getByRole('button', { name: 'Swipe', exact: true }).click();
  const key = await preferenceKey(page);
  await page.evaluate(k => localStorage.setItem(k, 'invalid json'), key);
  await page.getByRole('button', { name: 'Compare' }).click();
  await page.getByRole('button', { name: 'Load another pair' }).click();
  await expect(page.locator('.inline-error[role="alert"]')).toBeVisible();
  await page.screenshot({ path: 'test-results/redesign-comparison-error.png', fullPage: true });
  await page.evaluate(k => localStorage.removeItem(k), key);
  await page.getByRole('button', { name: 'Load another pair' }).click();
  await expect(page.locator('.preference-card')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const region = page.getByRole('region', { name: /^Compare furniture/ });
  await region.focus(); await page.keyboard.press('ArrowDown');
  await expect(region).toBeFocused();
  await expect(page.locator('.preference-status')).toContainText('Preferences unchanged');
  await page.goto('/listings/sample-1');
  // The detail photo is server-rendered; retry the synthetic error until its
  // client handler has hydrated rather than racing React on navigation.
  await expect.poll(async () => {
    await page.locator('.detail-photo').evaluate(image => image.dispatchEvent(new Event('error')));
    return page.locator('.detail-photo').getAttribute('src');
  }).toMatch(/furniture-placeholder/);
  await expect.poll(() => page.locator('.detail-photo').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await page.goto('/missing-page'); await expect(page.getByRole('link', { name: 'Browse furniture' })).toBeVisible();
});

test('listing photo fits on a short laptop screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 780 });
  await page.goto('/listings/sample-1');
  const photo = (await page.locator('.detail-photo').boundingBox())!;
  expect(photo.y + photo.height).toBeLessThanOrEqual(780);
});
