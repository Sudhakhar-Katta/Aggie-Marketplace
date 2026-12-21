import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_NOT_SET_UP, isMissingBucketError, storageSetupError } from '../src/lib/storage-errors.ts';

test('a missing Storage bucket becomes a friendly message', () => {
  for (const error of [{ code: 'storage/bucket-not-found' }, { code: 'storage/no-default-bucket' }, { code: 'storage/project-not-found' }, { code: 'storage/unknown', status_: 404 }, { code: 'storage/unknown', customData: { serverResponse: '{"error":{"code":404,"message":"Not Found."}}' } }]) {
    assert.equal(isMissingBucketError(error), true, JSON.stringify(error));
    assert.equal((storageSetupError(error) as Error).message, STORAGE_NOT_SET_UP);
  }
});

test('other upload errors pass through unchanged', () => {
  for (const error of [{ code: 'storage/unauthorized' }, { code: 'storage/unknown', status_: 500 }, { code: 'storage/retry-limit-exceeded' }, new Error('Use up to four photos.'), null]) {
    assert.equal(isMissingBucketError(error), false);
    assert.equal(storageSetupError(error), error);
  }
});

test('common upload errors become plain sentences', async () => {
  const { friendlyStorageError, storageErrorMessage } = await import('../src/lib/storage-errors.ts');
  for (const code of ['storage/unauthorized', 'storage/unauthenticated', 'storage/quota-exceeded', 'storage/retry-limit-exceeded', 'storage/canceled', 'storage/invalid-checksum']) {
    const message = storageErrorMessage({ code });
    assert.ok(message && !message.includes('storage/') && message.endsWith('.'), code);
    assert.equal((friendlyStorageError({ code, message: 'Firebase Storage: raw' }) as Error).message, message);
  }
  assert.match(storageErrorMessage({ code: 'storage/retry-limit-exceeded' })!, /internet connection/);
  assert.equal(storageErrorMessage({ code: 'storage/bucket-not-found' }), STORAGE_NOT_SET_UP);
});

test('unknown errors keep passing through the friendly mapper', async () => {
  const { friendlyStorageError, storageErrorMessage } = await import('../src/lib/storage-errors.ts');
  const other = new Error('Use up to four photos.');
  for (const error of [other, { code: 'permission-denied' }, { code: 'storage/unknown', status_: 500 }, null, undefined]) {
    assert.equal(storageErrorMessage(error), null);
    assert.equal(friendlyStorageError(error), error);
  }
});
