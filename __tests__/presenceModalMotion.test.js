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
  assert.deepEqual(sheetMotion('slide', true), { kind: 'slide', openMs: 300, closeMs: 150 });
  assert.deepEqual(sheetMotion('fade', true), { kind: 'fade', openMs: OPEN_MS.fade, closeMs: 150 });
  assert.deepEqual(sheetMotion('none'), { kind: 'none', openMs: 0, closeMs: 0 });
  assert.deepEqual(sheetMotion(undefined), { kind: 'none', openMs: 0, closeMs: 0 });
  assert.ok(CLOSE_MS <= 150, 'the native window blocks touches for the whole close animation');
});

test('PresenceModal: the native Modal is always animationType none, mounted until the close animation ends', () => {
  assert.match(src, /<RNModal \{\.\.\.props\} visible=\{mounted\} animationType="none" onRequestClose=\{shown \? props\.onRequestClose : noop\} onDismiss=\{onNativeDismiss\} onShow=\{onShow\} statusBarTranslucent navigationBarTranslucent supportedOrientations=\{ORIENTATIONS\}>/);
  assert.match(src, /const \[mounted, setMounted\] = useState\(false\)/);
  // open = mount, then animate in; close = animate out, then unmount.
  // (the order of events is lib/presenceMachine, tested in presenceMachine.test.js)
  assert.match(src, /mount: \(v\) => setMounted\(v\)/);
  assert.match(src, /Animated\.timing\(p, \{ toValue: 1,/);
  assert.match(src, /Animated\.timing\(p, \{ toValue: 0, duration: m\.closeMs,[^\n]*\.start\(\(\{ finished \}\) => cb\(finished\)\)/);
  const mach = fs.readFileSync(path.join(__dirname, '..', 'lib', 'presenceMachine.js'), 'utf8');
  assert.match(mach, /ui\.close\(m, \(finished\) => \{ if \(finished\) done\(\); \}\)/);
  // the animation kind comes from the consumer's animationType prop
  assert.match(src, /sheetMotion\(props\.animationType, props\.transparent\)/);
  assert.match(src, /translateY/);
  // no prop of the consumer can put RN's own animation back
  assert.ok(src.indexOf('animationType="none"') > src.indexOf('{...props}'));
});

test('PresenceModal forwards onDismiss when the close animation ends (after the native Modal unmounts)', () => {
  assert.match(src, /onDismiss/);
  assert.match(src, /onDismissRef\.current = props\.onDismiss/);
  assert.match(src, /onDismiss=\{onNativeDismiss\}/);
  assert.match(src, /mount: \(v\) => setMounted\(v\)/);
});

// Defect of 4cd67b78 (seen on Android dt1): an OPAQUE native Modal window does not show the screen under it, so
// a 150 ms exit slide revealed plain white; and the consumer resets its state when it sets visible=false, so the
// live children (the blank new-protocol wizard) rendered during the exit.
test('opaque (non-transparent) modals close instantly, open instantly too (their native window starts on the white container of React Native, so an opacity 0 start flashes white in dark); transparent keep the 150 ms exit', () => {
  assert.deepEqual(sheetMotion('slide', false), { kind: 'none', openMs: 0, closeMs: 0 });
  assert.deepEqual(sheetMotion('fade', undefined), { kind: 'none', openMs: 0, closeMs: 0 });
  assert.deepEqual(sheetMotion('slide', true), { kind: 'slide', openMs: 300, closeMs: 150 });
  assert.deepEqual(sheetMotion('fade', true), { kind: 'fade', openMs: OPEN_MS.fade, closeMs: 150 });
  assert.match(src, /sheetMotion\(props\.animationType, props\.transparent\)/);
  // no exit animation when closeMs is 0: the native Modal unmounts at once (onDismiss still forwarded by done)
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'lib', 'presenceMachine.js'), 'utf8'), /if \(!m \|\| m\.closeMs === 0\) \{ done\(\); return; \}/);
});

test('PresenceModal freezes the children while closing: the last children seen while visible until unmount', () => {
  assert.match(src, /if \(shown\) frozen\.current = children;/);
  assert.match(src, /\{shown \? children : frozen\.current\}/);
});

test('an opaque modal starts fully visible (no opacity-0 first frame over the native white container)', () => {
  assert.match(src, /useRef\(new Animated\.Value\(motion\.kind === 'none' \? 1 : 0\)\)/);
});

test('during the exit the frozen children take no touch and the hardware back does nothing', () => {
  assert.match(src, /pointerEvents=\{shown \? 'auto' : 'none'\}/);
  assert.match(src, /onRequestClose=\{shown \? props\.onRequestClose : noop\}/);
  assert.ok(src.indexOf('onRequestClose={shown') > src.indexOf('{...props}'));
});

test('reopening during the exit animates from the current value; done() runs only while closing', () => {
  assert.match(src, /if \(fresh\) p\.setValue\(0\)/);
  const mach = fs.readFileSync(path.join(__dirname, '..', 'lib', 'presenceMachine.js'), 'utf8');
  assert.match(mach, /function done\(\) \{\s*if \(!closing\) return;\s*mounted = false;/);
});
