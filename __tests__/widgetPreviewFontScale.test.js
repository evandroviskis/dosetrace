'use strict';
// Found on the iPhone simulator 2026-12-16 at the largest Accessibility text size: the preview square of
// Ajustes > Widget (a fixed 130x130 picture of the widget) cut its text, because the texts grew with the system
// text size inside a box that cannot grow. The preview is a picture of the widget, so every text in it keeps
// its drawn size (maxFontSizeMultiplier) and the approved design stays the same at every system text size.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('every Text of the widget preview has maxFontSizeMultiplier', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'WidgetPreview.js'), 'utf8');
  const tags = src.match(/<Text\b[^>]*>/g) || [];
  assert.ok(tags.length >= 10, 'expected the preview texts');
  const bad = tags.filter((t) => !/maxFontSizeMultiplier=\{1\}/.test(t));
  assert.deepEqual(bad, []);
});

// Found on the Android emulator 2026-12-16 (font scale 2.0): maxFontSizeMultiplier caps the letter size but
// the fixed lineHeight of each Text still grows with the system scale, so "Next dose" was overlapped by the
// time and the lines drifted apart. allowFontScaling={false} freezes letter size and line height together.
test('every Text of the widget preview also freezes its line height (allowFontScaling false)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'WidgetPreview.js'), 'utf8');
  const tags = src.match(/<Text\b[^>]*>/g) || [];
  const bad = tags.filter((t) => !/allowFontScaling=\{false\}/.test(t));
  assert.deepEqual(bad, []);
});
