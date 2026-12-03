import { test, expect } from '@playwright/test';

// With JavaScript off, the page shows only the HTML the server sent. Every page below must already hold its header
// and heading there. A page loses all of it if `useSearchParams` is read by a component whose nearest <Suspense>
// wraps the whole page, so keep that read inside `SearchFromUrl` (src/components/browse.tsx) or `useUrlParams`
// (src/components/url-params.tsx), and don't wrap a page in <Suspense>.
// The dev server hides some cases (it rendered the old Saved page in full), so when changing these pages also run
// this file against a production build: `npm run build`, `npm run start`, then point PLAYWRIGHT_BASE_URL at it.
test.use({ javaScriptEnabled: false });

test('/browse shows its header, heading, search box and filters before JavaScript runs', async ({ page }) => {
  await page.goto('/browse');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find your kind of furniture');
  await expect(page.getByRole('searchbox', { name: 'Search furniture' })).toBeVisible();
  // Every filter lives in the Filters sheet; the first HTML holds the bar that opens it.
  await expect(page.locator('.filter-bar')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Filters/ })).toBeVisible();
});

// The server never knows what a student saved, so Saved's first HTML is its empty state, which (in the redesign)
// has no search box or filters.
test('/saved shows its header, heading and empty state before JavaScript runs', async ({ page }) => {
  await page.goto('/saved');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saved');
  await expect(page.getByRole('heading', { level: 2, name: 'Your next favorite is out there.' })).toBeVisible();
});

// From here on, the first HTML is the page as a signed-out visitor sees it with no query string.
test('/ shows the landing page before JavaScript runs', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your next place, furnished by Aggies.');
  await expect(page.getByRole('main').getByRole('link', { name: 'Get started' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'How it works' })).toBeVisible();
});

test('/login shows the sign-in page before JavaScript runs', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  await expect(page.getByText('Use your UC Davis Google account.')).toBeVisible();
});

// Onboarding has its own top bar instead of the site header.
test('/welcome shows step 1 before JavaScript runs', async ({ page }) => {
  await page.goto('/welcome');
  await expect(page.getByText('Step 1 of 5')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Furniture, from one Aggie to the next.');
  await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible();
});

// Sell and Inbox are for members, so what follows the heading waits for sign-in (and for the URL: an edit, a chat).
for (const [route, heading] of [['/sell', 'Sell furniture'], ['/inbox', 'Inbox']] as const) {
  test(`${route} shows its header and heading before JavaScript runs`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(page.getByRole('status', { name: /^Loading/ })).toBeVisible();
  });
}

// /signup only sends people on, so it has no content of its own to show.
test('/signup shows the header and a loading state before JavaScript runs', async ({ page }) => {
  await page.goto('/signup');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
});

test('/dashboard shows the header before JavaScript runs', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByRole('banner')).toBeVisible();
});

// The first HTML is the wrong view for some visitors. The inline script in <head> (src/lib/first-paint.ts) runs
// before anything is drawn and has globals.css show a loading state instead. Here the app's own script files are
// refused, so the page stays as it is before React starts: the HTML, the stylesheet and that one inline script.
test.describe('before the app has loaded', () => {
  test.use({ javaScriptEnabled: true });
  test.beforeEach(async ({ page }) => { await page.route('**/_next/static/**/*.js', route => route.abort()); });

  test('a browser last signed in as a member is not shown the landing page, the sign-in form or the "Sign in" links', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('aggie-member-hint-v1', '1'));
    await page.goto('/');
    await expect(page.locator('h1')).toHaveText('Your next place, furnished by Aggies.');
    await expect(page.locator('h1')).toBeHidden();
    await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0);

    await page.goto('/login');
    await expect(page.locator('h1')).toHaveText('Sign in');
    await expect(page.locator('h1')).toBeHidden();
    await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  });

  test('a query string that changes the page hides the no-query view', async ({ page }) => {
    await page.goto('/?q=desk');
    await expect(page.locator('h1')).toBeHidden();
    await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();

    for (const url of ['/welcome?step=4', '/welcome?edit=1']) {
      await page.goto(url);
      await expect(page.locator('h1')).toHaveText('Furniture, from one Aggie to the next.');
      await expect(page.locator('h1')).toBeHidden();
      await expect(page.getByText('Step 1 of 5')).toBeHidden();
    }

    await page.goto('/sell?edit=some-listing');
    await expect(page.locator('h1')).toHaveText('Sell furniture');
    await expect(page.locator('h1')).toBeHidden();
  });

  test('any other query string leaves the page alone', async ({ page }) => {
    await page.goto('/?utm_source=newsletter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your next place, furnished by Aggies.');
    await page.goto('/login?next=/saved');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  });
});

// The hint is only a guess. Once the app has loaded and nobody turns out to be signed in, the page must come back.
test.describe('once the app has loaded', () => {
  test.use({ javaScriptEnabled: true });

  test('a member hint that is out of date is removed, and the landing page shows', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('hint-planted')) return;
      sessionStorage.setItem('hint-planted', '1');
      localStorage.setItem('aggie-member-hint-v1', '1');
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your next place, furnished by Aggies.');
    expect(await page.evaluate(() => localStorage.getItem('aggie-member-hint-v1'))).toBeNull();
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  });
});
