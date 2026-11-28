import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIENT, OPTIONAL, SERVER, localDevEnv, missingNames, parseEnvFile, seedProjectId, seedTargetError } from '../scripts/lib/env.mjs';

test('missingNames lists unset or blank names in order', () => {
  assert.deepEqual(missingNames(['A', 'B', 'C', 'D'], { A: 'x', B: '', C: '   ' }), ['B', 'C', 'D']);
  assert.deepEqual(missingNames(['A'], { A: 'x' }), []);
  assert.deepEqual(missingNames(CLIENT, {}), CLIENT);
  assert.deepEqual(missingNames(['A'], undefined), ['A']);
});

test('Resend keys are optional, not part of the required server set', () => {
  assert.ok(OPTIONAL.includes('RESEND_API_KEY') && OPTIONAL.includes('RESEND_FROM_EMAIL'));
  assert.ok(!SERVER.some((name: string) => name.startsWith('RESEND_')));
  assert.ok(!CLIENT.some((name: string) => name.startsWith('RESEND_')));
});

test('parseEnvFile keeps names with non-empty values only', () => {
  const parsed = parseEnvFile('A=1\r\n# comment\nB=\nexport C = three \n  D=four=4\nbad line');
  assert.deepEqual(Object.keys(parsed), ['A', 'C', 'D']);
  assert.equal(parsed.D, 'four=4');
});

test('seeding only targets the emulator and demo- projects', () => {
  assert.match(seedTargetError({})!, /FIRESTORE_EMULATOR_HOST/);
  assert.equal(seedTargetError({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }), null);
  assert.equal(seedProjectId({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }), 'demo-aggie-furniture-plus');
  assert.match(seedTargetError({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', GCLOUD_PROJECT: 'aggie-furniture-plus' })!, /not a demo- project/);
  assert.match(seedTargetError({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'aggie-furniture-plus' })!, /not a demo- project/);
  assert.match(seedTargetError({ GCLOUD_PROJECT: 'demo-x' })!, /FIRESTORE_EMULATOR_HOST/);
});

test('dev:local env blanks .env.local names and points at demo emulators', () => {
  const env = localDevEnv({ PATH: '/bin', SECRET_FROM_SHELL: 'keep' }, ['NEXT_PUBLIC_FIREBASE_API_KEY', 'FIREBASE_ADMIN_PRIVATE_KEY', 'SOME_OTHER_REAL_VALUE']);
  assert.equal(env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, 'demo-aggie-furniture-plus');
  assert.equal(env.NEXT_PUBLIC_FIREBASE_API_KEY, 'demo-api-key');
  assert.equal(env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS, 'true');
  assert.equal(env.FIREBASE_ADMIN_PRIVATE_KEY, '');
  assert.equal(env.SOME_OTHER_REAL_VALUE, '');
  assert.equal(env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(env.PATH, '/bin');
  assert.deepEqual(missingNames(CLIENT, env), []);
});
