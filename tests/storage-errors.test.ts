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
