'use strict';
// Found on the iPhone simulator 2026-12-05 (pre-build re-walk 1.3.2, German, largest text size): the Today dose card
// header gave the right column (reminder times + the "Erinnerung" / "Due" tag) all the width it wanted, so the
// name column collapsed and "08:00 · 20:00" and the tag ran off the card's right edge. The right column may take at
// most a little over half the row and shrinks; the times wrap at their spaces; the tag shrinks. Nothing changes at
// the normal size (the times and the tag are far narrower than that).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'screens/TodayScreen.js'), 'utf8');
const style = (name) => { const m = src.match(new RegExp(`\\n  ${name}: \\{([^}]*)\\}`)); assert.ok(m, name); return m[1]; };

test('Today card header: the right column shrinks and never takes more than 55% of the row', () => {
  assert.match(style('dright'), /flexShrink: 1/);
  assert.match(style('dright'), /maxWidth: '55%'/);
  assert.match(style('dtimeRow'), /flexShrink: 1/);
  assert.match(style('dtime'), /flexShrink: 1/);
  assert.match(style('tagLater'), /flexShrink: 1/);
  assert.match(style('dueTag'), /flexShrink: 1/);
  assert.match(style('dinfo'), /flex: 1, minWidth: 0/);
});
