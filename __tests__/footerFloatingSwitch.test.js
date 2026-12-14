'use strict';
// Android, Fold open, Gboard 2026-12-13: on Sign in, E-mail tapped (docked keyboard, Entrar lifted above it), then
// Gboard switched to FLOATING from its toolbar. React Native Android (ReactRootView.checkForKeyboardEvents) sends no
// keyboardDidHide (the IME stays "visible") and no keyboardDidChangeFrame; it re-sends keyboardDidShow with
// height = ime inset - bar inset, which for a floating keyboard is 0 or a few dp negative ({ height: -8 }). The hook
// turned that unusable report into the split-screen estimate (a keyboard over the lower half, touching the window
// bottom), so the pinned footer kept rising and covered Senha. Rule: a non-positive report within the bar's size
// (reportsFloating) is a floating keyboard: the footer lifts 0 (the sheet's estimate is untouched).
const test = require('node:test');
const assert = require('node:assert/strict');
const { keyboardFrame, reportsFloating } = require('../lib/keyboardFrame');
const { footerLift } = require('../lib/keyboardLift');
const { read } = require('./helpers/extractFn');

const WIN = 2184;
const lift = (ec, floating) => {
  const k = keyboardFrame(ec, WIN, true);
  return footerLift({ kbTop: k.kbTop, kbHeight: k.kbHeight, windowHeight: WIN, bottomInset: 24, android: true, floating });
};

test('docked show, then a floating report with no hide: the footer lift follows the current keyboard (0)', () => {
  const docked = { screenY: 1700, height: 460 };
  const floatingReport = { screenY: 2160, height: -8 };
  assert.ok(lift(docked, reportsFloating(docked, true)) > 400, 'docked keyboard lifts the footer');
  assert.equal(reportsFloating(floatingReport, true), true);
  assert.equal(lift(floatingReport, reportsFloating(floatingReport, true)), 0, 'floating: lift 0');
});

test('reportsFloating: only an Android report with height 0 to -48; split-screen (-64), usable heights and iPhone are not', () => {
  assert.equal(reportsFloating({ screenY: 2160, height: 0 }, true), true);
  assert.equal(reportsFloating({ screenY: 2160, height: -24 }, true), true);
  assert.equal(reportsFloating({ screenY: 768, height: -64 }, true), false, 'split screen keeps its estimate');
  assert.equal(reportsFloating({ screenY: 1700, height: 460 }, true), false);
  assert.equal(reportsFloating({ screenY: 1700, height: -8 }, false), false);
  assert.equal(reportsFloating(null, true), false);
});

test('footerLift without the floating flag is unchanged', () => {
  assert.equal(footerLift({ kbTop: 480, kbHeight: 480, windowHeight: 960, bottomInset: 24 }), 456);
});

test('the hook feeds the flag and listens to keyboardDidChangeFrame too', () => {
  const src = read('components/useKeyboardLift.js');
  assert.match(src, /reportsFloating/);
  assert.match(src, /keyboardDidChangeFrame/);
  assert.match(src, /floating: floating\.current/);
});
