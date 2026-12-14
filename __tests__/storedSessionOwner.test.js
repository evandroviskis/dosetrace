'use strict';
// Review fix (feat/diario-insulina): hasStoredSession ignored the userId it was given and said yes for
// ANY stored session. Another account's session on the phone must not count as this account's.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { storedSessionIsFor } = require('../lib/deviceFlow');

test('the stored session counts only for its own user id', () => {
  assert.equal(storedSessionIsFor({ id: 'u1' }, 'u1'), true);
  assert.equal(storedSessionIsFor({ id: 'u2' }, 'u1'), false);
  assert.equal(storedSessionIsFor(null, 'u1'), false);
  assert.equal(storedSessionIsFor({}, 'u1'), false);
});

test('deviceRuntime hasStoredSession compares the stored user with the requested uid', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'lib/deviceRuntime.js'), 'utf8');
  assert.match(s, /hasStoredSession: async \(uid\) => [^\n]*storedSessionIsFor\(u, uid\)/);
});
