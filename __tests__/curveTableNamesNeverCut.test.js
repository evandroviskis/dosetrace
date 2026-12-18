'use strict';
// Android emulator 2026-12-17 (1080 px, pt/fr): the "Qtd. estimada" tables of the curve cut the compound names
// with an ellipsis ("Enantato de testo...", "Total c...") and split a word ("Enanthat / e de tes..."): the value
// column (up to 58% of the row, with the oil-at-the-site line) left the name about a third of the row, and the
// rows clamped the name to 1-3 lines. Now: the name is never clamped (it wraps at whole words), it keeps a floor
// of the row, the value column takes at most half, and a word wider than its room is drawn a little smaller
// (minScale), never split or cut.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'screens/SerumCurveScreen.js'), 'utf8');
const styleLine = (name) => {
  const m = src.match(new RegExp(`^\\s*${name}: \\{[^\\n]*\\},?$`, 'm'));
  assert.ok(m, `style ${name} not found`);
  return m[0];
};
const tagsOf = (cls) => src.split('\n').filter((l) => new RegExp(`style=\\{(\\[)?s\\.${cls}\\b`).test(l));

test('no name of the tables is clamped to a number of lines (no ellipsis)', () => {
  for (const cls of ['legendName', 'legendTier', 'legendLevel', 'readoutName']) {
    const lines = tagsOf(cls);
    assert.ok(lines.length >= 1, `${cls}: tags found`);
    for (const l of lines) assert.ok(!/numberOfLines/.test(l), `${cls} is clamped: ${l.trim()}`);
  }
  // the combined row's name is written over two source lines (Total combinado . Testosterona . date)
  assert.ok(!/s\.readoutName, \{ fontWeight: '700' \}\]\} numberOfLines/.test(src), 'combined readout name is clamped');
});

test('the combined row keeps the same floor for its name', () => {
  assert.match(src, /<View style=\{s\.legendNameCol\}>\s*<WholeWordText style=\{\[s\.legendName, \{ fontWeight: '700' \}\]\}/);
});

test('a name wider than its room shrinks a little (minScale), it is never split inside a word', () => {
  for (const cls of ['legendName', 'legendTier', 'legendLevel', 'readoutName']) {
    for (const l of tagsOf(cls)) assert.match(l, /minScale=\{/, `${cls}: ${l.trim()}`);
  }
});

test('the name keeps a floor of the row and the value column takes at most half', () => {
  assert.match(styleLine('readoutName'), /minWidth: '3\d%'/);
  assert.match(styleLine('legendNameCol'), /minWidth: '4\d%'/);
  const val = styleLine('valCol').match(/maxWidth: '(\d+)%'/);
  assert.ok(val && Number(val[1]) <= 50, styleLine('valCol'));
  const lvl = styleLine('legendLevel').match(/maxWidth: '(\d+)%'/);
  assert.ok(lvl && Number(lvl[1]) <= 42, styleLine('legendLevel'));
});

test('only theme tokens: no raw colour was added to the table styles', () => {
  for (const n of ['readoutName', 'legendNameCol', 'valCol', 'legendLevel', 'legendHalf']) {
    assert.ok(!/#[0-9a-fA-F]{3,8}\b|'white'|'black'/.test(styleLine(n)), n);
  }
});
