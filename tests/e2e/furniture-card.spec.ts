import { test, expect } from '@playwright/test';
import { sampleListings } from '../../src/lib/sample-data';
import { preferenceKey } from './preference-key';

test('carousel transitions keep the frame stable and honor reduced motion', async ({ page }) => {
  const items = sampleListings.map(item => ({ ...item, id: `fade-${item.id}`, imageUrls: [item.imageUrls[0], '/images/desk.png'] }));
  await page.addInitScript(listings => localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings, saved: [], skipped: [], blocked: [], conversations: [] })), items);
  await page.goto('/discover');
  const card = page.locator('.preference-card').first();
  const image = card.locator('.furniture-carousel-image img');
  const frame = card.locator('.furniture-card-photo');
  await expect(card.locator('.furniture-carousel-image')).toHaveAttribute('aria-busy', 'false');
  const before = await frame.boundingBox();
  await card.getByRole('button', { name: 'Next photo for A', exact: true }).click();
  await expect(card.getByLabel('Current photo for A')).toHaveText('2 / 2');
  await expect(card.locator('.furniture-carousel-image')).toHaveAttribute('aria-busy', 'false');
  await expect(image).toHaveCSS('animation-name', 'carousel-photo-reveal');
  await expect(image).toHaveCSS('animation-duration', '0.16s');
  await expect(image).toHaveCSS('opacity', '1');
  expect(await frame.boundingBox()).toEqual(before);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await card.getByRole('button', { name: 'Previous photo for A', exact: true }).click();
  await expect(card.getByLabel('Current photo for A')).toHaveText('1 / 2');
  await expect(card.locator('.furniture-carousel-image')).toHaveAttribute('aria-busy', 'false');
  await expect(image).toHaveCSS('animation-name', 'none');
  await expect(image).toHaveCSS('opacity', '1');
  await expect(page.locator('.preference-status')).toContainText('0 comparisons learned.');
});

for (const mode of ['Compare', 'Swipe']) test(`mobile photo swipes navigate in ${mode} without saving, rejecting or training`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const items = sampleListings.map(item => ({ ...item, id: `touch-${item.id}`, imageUrls: [item.imageUrls[0], '/images/desk.png'] }));
  await page.addInitScript(listings => localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings, saved: [], skipped: [], blocked: [], conversations: [] })), items);
  await page.goto('/discover');
  await page.getByRole('button', { name: mode, exact: true }).click();
  const card = mode === 'Compare' ? page.locator('.preference-card').first() : page.locator('.swipe-stage .furniture-card');
  const title = await card.locator('h2').innerText();
  const count = card.getByRole('status', { name: /^Current photo/ });
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  async function swipe(dx: number, dy = 0, selector = '.furniture-card-photo') {
    await card.locator(selector).scrollIntoViewIfNeeded();
    const box = (await card.locator(selector).boundingBox())!;
    const scrollBefore = await page.evaluate(() => scrollY);
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const step of [.2, .4, .6, .8, 1]) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * step, y: y + dy * step }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return scrollBefore;
  }
  await expect(count).toHaveText('1 / 2');
  await swipe(-110);
  await expect(count).toHaveText('2 / 2');
  await swipe(110);
  await expect(count).toHaveText('1 / 2');
  const scrollBefore = await swipe(5, -100);
  await expect(count).toHaveText('1 / 2');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scrollBefore);
  await expect(card.locator('h2')).toHaveText(title);
  const state = await page.evaluate(key => ({ marketplace: JSON.parse(localStorage.getItem('aggie-preview-v1')!), learning: localStorage.getItem(key) }), await preferenceKey(page));
  expect(state.marketplace.saved).toEqual([]);
  expect(state.marketplace.skipped).toEqual([]);
  expect(state.learning).toBeNull();
  if (mode === 'Swipe') {
    await swipe(-110, 0, '.furniture-card-title');
    await expect(card.locator('h2')).not.toHaveText(title);
    const skipped = await page.evaluate(() => JSON.parse(localStorage.getItem('aggie-preview-v1')!).skipped);
    expect(skipped).toHaveLength(1);
  }
});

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
  await expect(empty.locator('.furniture-dimensions')).toHaveText('Dimensions not provided');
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
  await expect(card).toHaveCSS('border-radius', '14px');
  await expect(card).toHaveCSS('padding', '0px');
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(card.locator('h2')).toHaveCSS('font-size', '22px');
  await expect(card.locator('.furniture-card-title strong')).toHaveCSS('color', 'rgb(22, 21, 19)');
  await expect(card.locator('.furniture-card-copy p').first()).toHaveCSS('font-size', '15px');
  await expect(card.locator('.furniture-card-photo img')).toHaveCSS('object-fit', 'contain');
  await card.screenshot({ path: 'test-results/furniture-card-standalone.png' });
});
