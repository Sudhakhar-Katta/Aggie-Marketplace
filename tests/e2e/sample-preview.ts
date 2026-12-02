import type { Page } from '@playwright/test';
import { previewListings, sampleListings } from '../../src/lib/sample-data';

/** How many cards Browse shows when preview mode starts: every preview listing that is available and not hidden. */
export const previewBrowseCount = previewListings.filter(item => item.status === 'available' && !item.hidden).length;

/**
 * Starts preview mode with only the 8 original sample listings. Preview mode itself starts with many more (those 8
 * plus the ones with Pixabay photos), too many for a test that needs a filter to leave fewer than two listings or
 * that works through every Compare pair. Call it before the first `goto`. It seeds once per tab, so whatever the
 * test then saves or changes survives its reloads.
 */
export async function startWithSampleListings(page: Page) {
  await page.addInitScript(listings => {
    if (sessionStorage.getItem('sample-listings-seeded')) return;
    sessionStorage.setItem('sample-listings-seeded', '1');
    localStorage.setItem('aggie-preview-v1', JSON.stringify({ listings, saved: [], skipped: [], blocked: [], conversations: [] }));
  }, sampleListings);
}
