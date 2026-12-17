'use strict';
// Found 2026-12-17 (iPhone Duo closed, dark theme, simulator): the consultation sheet and the privacy modal left an
// unthemed white strip at the right edge. PresenceModal pads every window by the side safe area (the status column),
// and the padded strip of an opaque page sheet showed the native window colour, not the app's. The strip is now
// painted with the window's own surface (a theme token the call site names; ground or raised).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('sheetSideSurface: an opaque window with a side inset paints the strip, nothing else does', () => {
  const { sheetSideSurface } = require('../lib/sheetInset');
  assert.deepEqual(sheetSideSurface({ color: '#282B30', left: 0, right: 195 }), { backgroundColor: '#282B30' });
  assert.deepEqual(sheetSideSurface({ color: '#282B30', left: 47, right: 0 }), { backgroundColor: '#282B30' });
  assert.deepEqual(sheetSideSurface({ color: '#282B30', left: 0, right: 0 }), {}); // no inset: untouched
  assert.deepEqual(sheetSideSurface({ transparent: true, color: '#282B30', right: 195 }), {}); // a scrim stays see-through
  assert.deepEqual(sheetSideSurface({ presentationStyle: 'fullScreen', color: '#282B30', right: 195 }), {}); // own black surface
  assert.deepEqual(sheetSideSurface({ right: 195 }), {}); // no colour known
});

test('PresenceModal paints the side strip from the surface prop (theme token), default raised', () => {
  const pm = read('components/PresenceModal.js');
  assert.match(pm, /sheetSideSurface\(/);
  assert.match(pm, /surface/);
  assert.match(pm, /<View style=\{\[s\.fill, side\]\} \{\.\.\.tapAwayProps\}>/);
});

test('the full-width windows on ground say so; the raised ones use the default', () => {
  assert.match(read('screens/components/GlucoseUnitSheets.js'), /<Modal[^>]*surface="ground"/);
  assert.match(read('screens/EntryOfferScreen.js'), /<Modal[^>]*surface="ground"/);
});
