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

// Found on the iPhone SE simulator 2026-12-17 (Ajustes > Widget, Quantidade estimada preview): the body of the
// level preview (chip + value + sparkline + footnote) was taller than the room under a two-line title inside the
// fixed 130x130 square, and the body is bottom-aligned, so the Estimate chip rose over the title text. The
// heights of the level body plus the two-line title must fit in the square.
test('level preview body fits under a two-line title inside the 130 square', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'WidgetPreview.js'), 'utf8');
  const num = (re) => { const m = src.match(re); assert.ok(m, String(re)); return Number(m[1]); };
  const pad = num(/widget: \{[^}]*padding: (\d+)/);
  const size = num(/widget: \{[^}]*height: (\d+)/);
  const titleH = 2 * num(/lblText: \{[^}]*lineHeight: (\d+)/);
  const chipH = num(/chip: \{[^}]*lineHeight: (\d+)/) + 2 * num(/chip: \{[^}]*paddingVertical: (\d+)/);
  const bigH = num(/bigLevel: \{[^}]*lineHeight: (\d+)/);
  const sparkH = num(/<Spark curve=\{l\.curve\}[^>]*height=\{(\d+)\}/);
  const tinyH = num(/tiny: \{[^}]*lineHeight: (\d+)/);
  const gap = num(/body: \{[^}]*gap: (\d+)/);
  const total = titleH + chipH + bigH + sparkH + tinyH + 3 * gap;
  assert.ok(total <= size - 2 * pad, `level preview needs ${total}px, the square has ${size - 2 * pad}px`);
});

// Found on the iPhone SE simulator 2026-12-17 (Ajustes > Widget, French): the preview title ended in an ellipsis
// ("Quantité estimée maint…"). The real widget swaps to the short title when the full one does not fit; the
// preview follows the same rule: it measures the full title (hidden copy, no line limit) and, when it needs more
// than the two lines the square gives it, shows titleShort so a title is never cut.
test('level preview swaps to the short title when the full title needs more than two lines', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'WidgetPreview.js'), 'utf8');
  assert.match(src, /titleShort/);
  assert.match(src, /onTextLayout/);
  assert.match(src, /lines\.length > 2/);
  assert.match(src, /measure: \{[^}]*position: 'absolute'[^}]*opacity: 0/);
});

// Found on the iPhone Duo 2026-12-17: the level preview footnote showed "Valor estimado a partir..." / "Valeur estimee a partir..."
// (one line, cut), so "Nao e um exame" was never visible. The small widget uses footnoteShort; the preview does too.
test('level preview shows the short footnote, so "not a lab test" is never cut', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'WidgetPreview.js'), 'utf8');
  assert.match(src, /style=\{s\.tiny\} numberOfLines=\{1\}>\{v\.footnoteShort \|\| v\.footnote\}/);
});
