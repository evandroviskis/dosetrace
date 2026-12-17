'use strict';
// Review of the open sheet: DoseEditSheet stays mounted with edit=null; when edit turns into a dose the first render still holds the
// old at/text. The reset effect marks the seed, and the keep effect skips that one pass instead of writing a wrong draft.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { consumeSeed } = require('../lib/doseEdit');

test('consumeSeed: a marked seed skips one keep pass and clears itself', () => {
  const seeded = { current: true };
  assert.equal(consumeSeed(seeded), true);
  assert.equal(seeded.current, false);
  assert.equal(consumeSeed(seeded), false);
});

test('closed to open with the old at of an earlier dose: the first pass keeps nothing', () => {
  const kept = [];
  const seeded = { current: true }; // reset effect ran: the state is about to change to this dose
  const pass = () => { if (consumeSeed(seeded)) return; kept.push('keep'); };
  pass(); // first render: stale at/text
  assert.deepEqual(kept, []);
  pass(); // second render: the dose's own values (user edits from here on)
  assert.deepEqual(kept, ['keep']);
});

test('the sheet marks the seed in the reset effect and skips in the keep effect, without a key', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'DoseEditSheet.js'), 'utf8');
  assert.match(src, /seeded\.current = true/);
  assert.match(src, /consumeSeed\(seeded\)/);
  assert.doesNotMatch(src, /<DoseEditSheet[^>]*key=/);
  const log = fs.readFileSync(path.join(__dirname, '..', 'screens', 'LogScreen.js'), 'utf8');
  assert.doesNotMatch(log, /<DoseEditSheet[^>]*key=/);
});
