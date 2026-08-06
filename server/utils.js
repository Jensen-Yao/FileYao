import crypto from 'node:crypto';
import path from 'node:path';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function createTransferCode(length = 8) {
  let code = '';
  for (let index = 0; index < length; index += 1) {
    code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeTransferCode(value = '') {
  return String(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function displayTransferCode(value = '') {
  const code = normalizeTransferCode(value);
  return code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

export function createManageToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function tokenMatches(token, expectedHash) {
  if (!token || !expectedHash) return false;
  const actual = Buffer.from(hashToken(token));
  const expected = Buffer.from(expectedHash);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function safeFileExtension(filename = '') {
  const extension = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return extension.slice(0, 12);
}

export function createObjectKey(code, filename) {
  return `transfers/${code}/${crypto.randomUUID()}${safeFileExtension(filename)}`;
}

export function isExpired(isoDate) {
  return new Date(isoDate).getTime() <= Date.now();
}

export function parseBearerToken(header = '') {
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1] || '';
}
