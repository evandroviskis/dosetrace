'use strict';
// Council 1.3.2 (release engineer, 2026-12-03; founder 232: say nothing else unless rejected): the App Review notes
// of 1.3.2 say what the code field on the paywall and in Settings does — it records which creator referred the
// person and unlocks nothing (Apple 3.1.1). Added by scripts/asc-create-and-submit.cjs like the one-device note.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const s = fs.readFileSync(path.join(__dirname, '..', 'scripts/asc-create-and-submit.cjs'), 'utf8');
test('the review notes carry the referral-code sentence, added once, before the closing', () => {
  const m = s.match(/const REFERRAL_NOTE = '([^']+)';/);
  assert.ok(m, 'REFERRAL_NOTE');
  assert.match(m[1], /unlocks nothing/);
  assert.match(m[1], /In-App Purchase/);
  assert.doesNotMatch(m[1], /calculat/i, 'founder 232: nothing about the syringe math');
  assert.match(s, /const notes = withNote\(withNote\(rd\.attributes\.notes, ONE_DEVICE_NOTE\), REFERRAL_NOTE\);/);
});
