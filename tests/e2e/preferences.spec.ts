import { test, expect } from '@playwright/test';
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
  await page.getByRole('button',{name:'Load another pair'}).click();
  await expect(page.getByText('No new same-category pairs match your filters.',{exact:false})).toBeVisible();
});

test('Compare strictly keeps every pair in the same category and stops instead of mixing categories', async ({ page }) => {
  await page.goto('/discover');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  for (let i = 0; i < 3; i++) {
    await expect(page.locator('.preference-card')).toHaveCount(2);
    const categories = await page.locator('.preference-card .comparison-category').allTextContents();
    expect(categories).toHaveLength(2);
    expect(categories[0]).toBe(categories[1]);
    await page.getByRole('button', { name: 'Neither', exact: true }).click();
  }
  await expect(page.locator('.preference-card')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No new same-category pairs match your filters.' })).toBeVisible();
  await page.getByRole('radio', {name: 'Lighting', exact: true}).check();
  await page.getByRole('button', { name: 'Load another pair' }).click();
  await expect(page.locator('.preference-card')).toHaveCount(0);
  await expect(page.getByText('Compare requires two available listings in the same category.', { exact: false })).toBeVisible();
});
