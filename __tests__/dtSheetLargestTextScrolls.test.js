'use strict';
// iPhone SE at the largest accessibility text size (AX5), 2026-12-18: "Sua conta foi aberta em outro aparelho" (and any
// long centered sheet) grew taller than the screen: the title and the buttons ran past the edges and could not be
// reached. A centered sheet without a field now never grows past the window: its text scrolls, its buttons stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'ProtocolParts.js'), 'utf8');
const sheet = src.slice(src.indexOf('export function DTSheet('), src.indexOf('export function DTActionSheet('));

test('DTSheet takes a default height cap from the window when the caller gives none', () => {
  assert.match(src, /import \{ useWindowSize \} from '\.\.\/\.\.\/lib\/windowSize'/);
  assert.match(sheet, /useWindowSize\(\)/);
  assert.match(sheet, /const cap = maxHeight \|\| /);
});
test('the cap uses the scroll body (text scrolls, buttons stay) and leaves sheets with a field alone', () => {
  assert.match(sheet, /shown\.input \? null :/);
  assert.match(sheet, /\{cap \? \(\s*<ScrollView/);
  assert.match(sheet, /!maxHeight && cap \? \{ maxHeight: cap \} : null/);
});
