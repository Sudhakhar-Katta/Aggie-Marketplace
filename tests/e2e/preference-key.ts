import type { Page } from '@playwright/test';

/**
 * The localStorage key that holds preview Compare learning. It ends in a random id that the app
 * creates when it starts (`aggie-preview-user-v1`), so this waits for that id instead of guessing the key.
 */
export async function preferenceKey(page: Page) {
  const id = await page.waitForFunction(() => localStorage.getItem('aggie-preview-user-v1'));
  return `aggie-preferences-v1-${await id.jsonValue()}`;
}
