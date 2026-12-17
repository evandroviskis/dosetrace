'use strict';
// Found 2026-12-17 (iPhone Duo closed, Nova medição > Outra medida, simulator): with the keyboard up on "Nome da medida",
// tapping Valor (half hidden above the fixed Salvar) left it cut in half; it showed only after the keyboard went away and
// came back. Cause: useSheetKeyboard scrolled the focused field only when the keyboard's lift changed (keyboardDidShow),
// and moving the focus from one field to the next keeps the keyboard up, so nothing ran. The hook now gives every field an
// onFieldFocus; the measurement sheet wires it on every field (name, value, unit, note). Bottom padding of the sheet's
// scroll content clears the pinned Salvar when scrolled to the end.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('useSheetKeyboard returns onFieldFocus, which scrolls the focused field once the keyboard is up', () => {
  const src = read('components/useSheetKeyboard.js');
  assert.match(src, /onFieldFocus/);
  assert.match(src, /enabled \? onFieldFocus : undefined|onFieldFocus: enabled/);
  // a field focused while the keyboard is already up: scroll it (the show event covers the first focus)
  assert.match(src, /function onFieldFocus\(\) \{[^}]*kbRef\.current[^}]*focusScroll/s);
});

test('MeasurementSheet: every text field (name, value, unit, note) scrolls itself into view on focus', () => {
  const src = read('screens/components/MeasurementSheet.js');
  const inputs = src.match(/<TextInput [^\n]*\/>/g) || [];
  assert.equal(inputs.length, 3);
  for (const line of inputs) assert.match(line, /onFocus=\{focusOf\}/);
  assert.match(src, /<NoteField [^\n]*onFocus=\{focusOf\}/);
  assert.match(src, /const focusOf = \(\) => \{ setActive\(null\); if \(kb\.onFieldFocus\) kb\.onFieldFocus\(\); \}/);
});

test('MeasurementSheet: the scroll content ends with room that clears the Salvar footer', () => {
  const src = read('screens/components/MeasurementSheet.js');
  assert.match(src, /contentContainerStyle=\{\[s\.body, ms\.bodyEnd\]\}/);
  assert.match(src, /bodyEnd: \{ paddingBottom: 28 \}/);
});
