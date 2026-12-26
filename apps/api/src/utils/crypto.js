'use strict';
const crypto = require('crypto');

function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }

function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function passwordOk(given, expected) {
  const a = Buffer.from(sha256(given || ''));
  const b = Buffer.from(sha256(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { sha256, newToken, passwordOk };
