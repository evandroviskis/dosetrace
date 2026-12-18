'use strict';
// iPhone SE at the largest accessibility text size (AX5), 2026-12-18, light: in the new measurement sheet,
// Pressao arterial, the unit inside the three small boxes drew "mm / Hg" and "bp / m" on two lines.
// A unit is one word: one line, shrinking a little instead of splitting.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../screens/components/MeasurementSheet.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the unit in a small measurement box stays on one line and shrinks instead of splitting', () => {
  const m = src.match(/<Text style=\{s\.u\}[^>]*>\{extra\}/);
  assert.ok(m, 'the small box unit is a Text');
  assert.match(m[0], /numberOfLines=\{1\}/);
  assert.match(m[0], /adjustsFontSizeToFit/);
  assert.match(m[0], /minimumFontScale=/);
});
