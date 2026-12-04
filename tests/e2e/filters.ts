import type { Page } from '@playwright/test';

/** Opens the Filters sheet (Browse, Saved and Discover share it) and returns it. */
export async function openFilters(page: Page) {
  await page.getByRole('button', { name: /^Filters/ }).click();
  return page.getByRole('dialog', { name: 'Furniture filters' });
}

/** Closes the Filters sheet with its "Show …" button. */
export async function closeFilters(page: Page) {
  await page.getByRole('dialog', { name: 'Furniture filters' }).getByRole('button', { name: /^Show / }).click();
}
