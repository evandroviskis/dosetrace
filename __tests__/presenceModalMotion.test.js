'use strict';
// Proven iOS defect (docs/evidence/2026-12-14-toque-engolido): after a sheet closes, iOS swallows every touch
// until the native UIKit dismiss ends (~0.52 s with animationType slide/fade; the touch works at 0.3 s with
// "none"). PresenceModal therefore never lets React Native animate: the native Modal is always "none", the
// component animates its own content and unmounts the native Modal when a SHORT close animation ends.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { sheetMotion, OPEN_MS, CLOSE_MS } = require('../lib/sheetMotion');

const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'PresenceModal.js'), 'utf8');

test('slide sheets slide up (about 300 ms) and close short; fade sheets fade; none is instant', () => {
  assert.deepEqual(sheetMotion('slide'), { kind: 'slide', openMs: 300, closeMs: 150 });
  assert.deepEqual(sheetMotion('fade'), { kind: 'fade', openMs: OPEN_MS.fade, closeMs: 150 });
  assert.deepEqual(sheetMotion('none'), { kind: 'none', openMs: 0, closeMs: 0 });
  assert.deepEqual(sheetMotion(undefined), { kind: 'none', openMs: 0, closeMs: 0 });
  assert.ok(CLOSE_MS <= 150, 'the native window blocks touches for the whole close animation');
});

test('PresenceModal: the native Modal is always animationType none, mounted until the close animation ends', () => {
  assert.match(src, /<RNModal \{\.\.\.props\} visible=\{mounted\} animationType="none" onDismiss=\{fireDismiss\} statusBarTranslucent navigationBarTranslucent>/);
  assert.match(src, /const \[mounted, setMounted\] = useState\(shown\)/);
  // open = mount, then animate in; close = animate out, then unmount.
  assert.match(src, /if \(shown\) \{[\s\S]*setMounted\(true\)[\s\S]*Animated\.timing\(/);
  assert.match(src, /const done = \(\) => \{\s*setMounted\(false\);/);
  assert.match(src, /\.start\(\(\{ finished \}\) => \{ if \(finished\) done\(\); \}\)/);
  // the animation kind comes from the consumer's animationType prop
  assert.match(src, /sheetMotion\(props\.animationType\)/);
  assert.match(src, /translateY/);
  // no prop of the consumer can put RN's own animation back
  assert.ok(src.indexOf('animationType="none"') > src.indexOf('{...props}'));
});

test('PresenceModal forwards onDismiss when the close animation ends (after the native Modal unmounts)', () => {
  assert.match(src, /onDismiss/);
  assert.match(src, /onDismissRef\.current = props\.onDismiss/);
  assert.match(src, /onDismiss=\{fireDismiss\}/);
  assert.match(src, /setMounted\(false\)/);
});
