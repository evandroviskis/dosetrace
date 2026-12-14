'use strict';
// Android 2026-12-13 (fold7c, dt1, Gboard with its strip): the pinned footer button ("Entrar", "Salvar") stood
// half under the keyboard. Measured: window 960 dp, bottom inset 24, keyboardDidShow { screenY: 623.6,
// height: 312.4 } - React Native Android reports the height WITHOUT the navigation bar, so screenY + height =
// 936 = window - inset, and the footer (resting at 936, above the inset) must rise by 312.4, not by
// height - inset (288.4: 24 dp short = the inset). iPhone reports the height WITH the home indicator.
// The lift is the gap between the footer's resting bottom (window - inset) and the keyboard's top.
const test = require('node:test');
const assert = require('node:assert/strict');
const { footerLift } = require('../lib/keyboardLift');
const { read } = require('./helpers/extractFn');

test('Android, measured on fold7c: the footer rises by the whole reported height (the strip is inside it)', () => {
  const rise = footerLift({ kbTop: 623.6190185546875, kbHeight: 312.3809509277344, windowHeight: 960, bottomInset: 24 });
  assert.ok(Math.abs(rise - 312.38) < 0.01, String(rise));
  // the footer's bottom (936 - rise) is exactly the keyboard's top
  assert.ok(Math.abs(936 - rise - 623.619) < 0.01);
});

test('iPhone: height includes the home indicator, so the rise is the height minus the inset', () => {
  assert.equal(footerLift({ kbTop: 510, kbHeight: 334, windowHeight: 844, bottomInset: 34 }), 300);
});

test('floating / split-screen estimate (kbTop = window - height): same rise as before, height - inset', () => {
  assert.equal(footerLift({ kbTop: 480, kbHeight: 480, windowHeight: 960, bottomInset: 24 }), 456);
});

test('no keyboard, or nothing usable: 0; no kbTop falls back to the height (minus the inset off Android only)', () => {
  assert.equal(footerLift({ kbTop: null, kbHeight: 0, windowHeight: 960, bottomInset: 24 }), 0);
  assert.equal(footerLift({ kbTop: 2000, kbHeight: 300, windowHeight: 960, bottomInset: 24 }), 0, 'a keyboard below the footer lifts nothing');
  assert.equal(footerLift({ kbTop: null, kbHeight: 300, windowHeight: 0, bottomInset: 24, android: true }), 300);
  assert.equal(footerLift({ kbTop: null, kbHeight: 300, windowHeight: 0, bottomInset: 24, android: false }), 276);
});

test('the hook hands out the rise and the sign-in and Edit profile footers use it (no kbHeight - insets.bottom)', () => {
  assert.match(read('components/useKeyboardLift.js'), /footerLift: \(bottomInset = 0\) =>/);
  for (const f of ['screens/AuthScreen.js', 'screens/SettingsScreen.js']) {
    const src = read(f);
    assert.doesNotMatch(src, /kbHeight - insets\.bottom/, f);
    assert.match(src, /[fF]ooterLift\(insets\.bottom\)/, f);
  }
});

// Fold 7 open, 2026-12-13: Gboard FLOATING (undocked) floats in the middle of the window; the footer rose by
// window - inset - kbTop and covered the Senha field. A floating keyboard's bottom (screenY + height) is clearly
// above the window's bottom: the footer must not rise at all. A docked one ends at the window bottom (within the
// navigation bar: the reported height leaves the bar out, so the end is window - inset).
test('floating keyboard (its bottom is well above the window bottom): the footer does not rise', () => {
  assert.equal(footerLift({ kbTop: 700, kbHeight: 420, windowHeight: 2184, bottomInset: 24, android: true }), 0);
  assert.equal(footerLift({ kbTop: 1200, kbHeight: 500, windowHeight: 2184, bottomInset: 0, android: true }), 0);
});

test('docked keyboard (bottom at window - inset, or at the window bottom) and a closed one keep their lift', () => {
  assert.ok(Math.abs(footerLift({ kbTop: 623.619, kbHeight: 312.381, windowHeight: 960, bottomInset: 24 }) - 312.381) < 0.01);
  assert.equal(footerLift({ kbTop: 660, kbHeight: 300, windowHeight: 960, bottomInset: 0, android: true }), 300);
  assert.equal(footerLift({ kbTop: 1800, kbHeight: 384, windowHeight: 2184, bottomInset: 0 }), 384);
  assert.equal(footerLift({ kbTop: null, kbHeight: 0, windowHeight: 960, bottomInset: 24 }), 0);
});
