'use strict';
// Android walk 3: four type cards lay out 2 x 2 so no word breaks mid-word at phone width.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PS = fs.readFileSync(path.join(__dirname, '..', 'screens/ProtocolsScreen.js'), 'utf8');

test('the type tiles wrap into a 2 x 2 grid when the insulin card is there, one row of three otherwise', () => {
  assert.match(PS, /tiles: \{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 \}/);
  assert.match(PS, /tileWide: \{ flexBasis: '47%' \}/);
  assert.match(PS, /style=\{\[s\.tile, !editingId && s\.tileWide, on && s\.tileOn\]\}/);
});

test('Android walk 4: the suggestion row and the insulin question scroll above the keyboard', () => {
  assert.match(PS, /const nameBlockY = useRef\(0\)/);
  assert.match(PS, /<View onLayout=\{\(e\) => \{ nameBlockY\.current = e\.nativeEvent\.layout\.y; \}\}>\s*<Fld s=\{s\} label=\{t\('protocols_compound_name'\)\}>/);
  assert.match(PS, /if \(!showModal \|\| !\(insQShown \|\| suggShown\)\) return;[\s\S]*modalScrollRef\.current\.scrollTo\(\{ y: Math\.max\(0, nameBlockY\.current - 8\)/);
  assert.match(PS, /\{!editingId && \(type === 'rtu' \|\| type === 'recon'\) && name && insulinNo !== name/);
});
