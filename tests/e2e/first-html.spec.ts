import { test, expect } from '@playwright/test';

// With JavaScript off, the page shows only the HTML the server sent. Browse and Saved must already hold their
// header and heading there, plus Browse's search box and filters. They lose all of it if `useSearchParams` is read
// by a component whose nearest <Suspense> wraps the whole page, so keep that read inside `SearchFromUrl`
// (src/components/browse.tsx).
// The dev server hides some cases (it rendered the old Saved page in full), so when changing these pages also run
// this file against a production build: `npm run build`, `npm run start`, then point PLAYWRIGHT_BASE_URL at it.
test.use({ javaScriptEnabled: false });

test('/browse shows its header, heading, search box and filters before JavaScript runs', async ({ page }) => {
  await page.goto('/browse');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find your kind of furniture');
  await expect(page.getByRole('searchbox', { name: 'Search furniture' })).toBeVisible();
  await expect(page.locator('.filter-controls')).toHaveCount(1);
});

// The server never knows what a student saved, so Saved's first HTML is its empty state, which (in the redesign)
// has no search box or filters.
test('/saved shows its header, heading and empty state before JavaScript runs', async ({ page }) => {
  await page.goto('/saved');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved');
  await expect(page.getByRole('heading', { level: 2, name: 'Your next favorite is out there.' })).toBeVisible();
});
