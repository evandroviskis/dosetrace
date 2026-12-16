'use strict';
// Pre-build pass 2026-12-16 (Android dt1): an old emailed link that failed showed the "Link expirado" sheet; the
// person then opened a good link, signed in ("Email confirmed"), and the stale "Link expired" sheet came back
// over Today. A confirm link that signs the person in ends the failure state left by an earlier failed link.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '../App.js'), 'utf8');

test('a confirm link that signs in clears an earlier failed-link sheet', () => {
  const i = app.indexOf('const { ok, error } = await confirmLinkSignIn(');
  assert.ok(i > 0);
  const after = app.slice(i, i + 1200);
  const okPart = after.slice(after.indexOf('rememberLink(key);', after.indexOf('if (!ok)')));
  assert.match(okPart.slice(0, 400), /setLinkFailed\(\(v\) => \(v === 'confirm' \|\| v === 'reset' \? false : v\)\)/);
});
