import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createManageToken,
  createObjectKey,
  createTransferCode,
  displayTransferCode,
  hashToken,
  normalizeTransferCode,
  tokenMatches,
} from './utils.js';

test('transfer codes are human-readable and normalized', () => {
  const code = createTransferCode();
  assert.match(code, /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/);
  assert.equal(normalizeTransferCode('ab12-cd34'), 'AB12CD34');
  assert.equal(displayTransferCode('AB12CD34'), 'AB12-CD34');
});

test('management tokens compare through their hash', () => {
  const token = createManageToken();
  const hash = hashToken(token);
  assert.equal(tokenMatches(token, hash), true);
  assert.equal(tokenMatches(`${token}x`, hash), false);
});

test('object keys do not expose the original filename', () => {
  const key = createObjectKey('AB12CD34', 'private report.PDF');
  assert.match(key, /^transfers\/AB12CD34\/[a-f0-9-]+\.pdf$/);
  assert.doesNotMatch(key, /private|report/);
});
