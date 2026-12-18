'use strict';
// DM-33 (Android proof 2026-12-18, dt1 dark, uiautomator bounds): the Cancel X of the sheets was 34 dp, the glucose /
// pressure / other tabs 40 dp, the When / Medication / Meal chips 38 dp and the diary actions ("Measurement", "Sheet for the
// appointment") 36 pt, under the 44 pt minimum. The look stays; each control gets a hit slop that brings its touch area to
// at least 44 pt (height + top + bottom slop, or width + sides for the round X).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', f), 'utf8');
// Every <TouchableOpacity ...>...</TouchableOpacity> whose opening tag mentions `styleRx`.
function elements(src, styleRx) {
  const out = [];
  let i = 0;
  for (;;) {
    const a = src.indexOf('<TouchableOpacity', i);
    if (a < 0) break;
    const b = src.indexOf('</TouchableOpacity>', a);
    const el = src.slice(a, b);
    const open = el.slice(0, el.indexOf('>', el.indexOf('style=')) + 1);
    if (styleRx.test(open)) out.push(el);
    i = b + 1;
  }
  return out;
}
function slop(el) {
  const m = el.match(/hitSlop=\{\{([^}]*)\}\}/);
  if (!m) return { top: 0, bottom: 0, left: 0, right: 0 };
  const g = (k) => { const r = m[1].match(new RegExp(`${k}:\\s*(\\d+)`)); return r ? Number(r[1]) : 0; };
  return { top: g('top'), bottom: g('bottom'), left: g('left'), right: g('right') };
}

const CASES = [
  // [file, style regex, style name in StyleSheet (file), height-or-minHeight key, how many elements at least]
  ['InsulinSheets.js', /style=\{s\.x\}/, 'x', 32, 2, 'both'],
  ['MeasurementSheet.js', /style=\{s\.x\}/, 'x', 32, 1, 'both'],
  ['GlucoseUnitSheets.js', /style=\{s\.x\}/, 'x', 32, 1, 'both'],
  ['MeasurementSheet.js', /style=\{\[ms\.segItem/, 'segItem', 38, 1, 'v'],
  ['MeasurementSheet.js', /style=\{\[s\.chip,/, 'chip', 36, 2, 'v'],
  ['InsulinSheets.js', /style=\{\[s\.chip,/, 'chip', 36, 4, 'v'],
  ['InsulinCreateFlow.js', /style=\{\[s\.chip,/, 'chip', 36, 1, 'v'],
  ['InsulinSheets.js', /style=\{\[s\.un,/, 'un', 40, 2, 'v'],
  ['InsulinSheets.js', /style=\{\[s\.cb,/, 'cb', 24, 1, 'both'],
  ['InsulinDiarySection.js', /style=\{s\.addBtn\}/, 'addBtn', 36, 1, 'v'],
  ['InsulinDiarySection.js', /style=\{s\.sheetBtn\}/, 'sheetBtn', 36, 1, 'v'],
];

for (const [file, rx, name, size, min, axes] of CASES) {
  test(`DM-33: ${file} ${name} reaches 44 pt`, () => {
    const src = read(file);
    const els = elements(src, rx);
    assert.ok(els.length >= min, `${els.length} elements found, expected at least ${min}`);
    for (const el of els) {
      const s = slop(el);
      assert.ok(size + s.top + s.bottom >= 44, `${name}: ${size} + ${s.top}+${s.bottom} < 44`);
      if (axes === 'both') assert.ok(size + s.left + s.right >= 44, `${name}: width ${size} + ${s.left}+${s.right} < 44`);
    }
  });
}

test('DM-33: the text fields of the sheets (name, value, unit, note) are 44 pt tall, the box around them keeps its 46 pt look', () => {
  const src = read('InsulinSheets.js');
  const note = src.match(/\n  note: \{([^}]*)\}/)[1];
  const noteIn = src.match(/\n  noteIn: \{([^}]*)\}/)[1];
  const num = (str, k) => Number((str.match(new RegExp(`${k}:\\s*(\\d+)`)) || [])[1]);
  assert.ok(num(noteIn, 'minHeight') >= 44, 'the field itself is the touch target');
  assert.ok(num(note, 'paddingVertical') * 2 + num(noteIn, 'minHeight') <= num(note, 'minHeight'), 'the box does not grow');
});
