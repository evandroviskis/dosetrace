'use strict';
// Android emulator 2026-12-17 (1080 px, system text 1.3): the chart legend line "programadas, nao marcadas
// como concluidas" ran to the card's right edge. Each legend key is a row (mark + text) in a wrapping row; a
// key wider than the card kept its text on one line. Now the key may take at most the card's width and its
// text shrinks into it and wraps at whole words (WholeWordText), never touching the edge.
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

test('a legend key never grows past the card: it is capped at the full width', () => {
  assert.match(styleLine('legendKey'), /maxWidth: '100%'/);
});

test('the legend key text shrinks into the room beside its mark and wraps (no clamp)', () => {
  assert.match(styleLine('legendKeyText'), /flexShrink: 1/);
  const tags = src.split('\n').filter((l) => /style=\{s\.legendKeyText\}/.test(l));
  assert.ok(tags.length >= 6);
  for (const l of tags) assert.ok(!/numberOfLines/.test(l), l.trim());
});

test('the legend mark keeps its size while the text wraps', () => {
  for (const n of ['lgSolid', 'lgBand', 'lgDepot', 'lgTick', 'lgTickHollow']) {
    assert.match(styleLine(n), /width: /, n);
  }
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|'white'|'black'/.test(styleLine('legendKey') + styleLine('legendKeyText')));
});
