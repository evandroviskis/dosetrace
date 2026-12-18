'use strict';
// Found on the iPhone SE simulator 2026-12-18 at Accessibility extra large text: in the Measurements diary the row
// time ("00:49") drew one character per line, because its column width was measured for the 14 pt font while the
// text itself grew with the system text size. The time stops growing at 1.4x (as the sheet bars do) and the column
// is that much wider; the time never wraps.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../screens/components/InsulinDiarySection.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the diary row time never wraps: capped at 1.4x, one line, its column grows with the size it can reach', () => {
  assert.match(src, /const TIME_MAX_SCALE = 1\.4;/);
  assert.match(src, /import \{ useWindowSize \} from '\.\.\/\.\.\/lib\/windowSize';/);
  assert.match(src, /Math\.min\(useWindowSize\(\)\.fontScale \|\| 1, TIME_MAX_SCALE\)/);
  assert.match(src, /const timeW = Math\.ceil\(timeColumnWidth\(language, timeFormat\) \* timeScale\);/);
  const t = src.match(/<Text style=\{\[s\.time, \{ width: timeW \}\]\}[^>]*>/);
  assert.ok(t, 'time text found');
  assert.match(t[0], /maxFontSizeMultiplier=\{TIME_MAX_SCALE\}/);
  assert.match(t[0], /numberOfLines=\{1\}/);
});
