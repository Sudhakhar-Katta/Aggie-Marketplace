import { test, expect } from '@playwright/test';

// With JavaScript off, the page shows only the HTML the server sent. Browse and Saved must already hold their
// header, heading, search box and filters there. They lose all of it if `useSearchParams` is read by a component
// whose nearest <Suspense> wraps the whole page, so keep that read inside `SearchFromUrl` (src/components/browse.tsx).
// The dev server hides some cases (it rendered the old Saved page in full), so when changing these pages also run
// this file against a production build: `npm run build`, `npm run start`, then point PLAYWRIGHT_BASE_URL at it.
test.use({ javaScriptEnabled: false });

for (const [route, heading] of [['/browse', /Make yourself\s*at home\./], ['/saved', /Good finds, kept close\./]] as const) {
  test(`${route} shows its header, heading, search box and filters before JavaScript runs`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(page.getByRole('searchbox', { name: 'Search furniture' })).toBeVisible();
    await expect(page.locator('.filter-controls')).toHaveCount(1);
  });
}
