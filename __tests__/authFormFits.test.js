'use strict';
// iPhone Duo 2026-12-13 (G1): "Criar conta" sat half under the pinned Entrar button at rest. When the form is
// taller than the room above the footer the page tightens its gaps (measured, not guessed); on a tall screen it
// keeps the approved spacing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');
const { authCompact } = require('../lib/authLayout');

test('G1: compact only when the natural form height exceeds the room above the footer', () => {
  assert.equal(authCompact({ naturalHeight: 700, viewHeight: 640 }), true);
  assert.equal(authCompact({ naturalHeight: 600, viewHeight: 640 }), false);
  assert.equal(authCompact({ naturalHeight: 640, viewHeight: 640 }), false);
});

test('G1: nothing measured yet means the approved spacing', () => {
  assert.equal(authCompact({}), false);
  assert.equal(authCompact({ naturalHeight: 700, viewHeight: 0 }), false);
  assert.equal(authCompact({ naturalHeight: 0, viewHeight: 640 }), false);
});

test('G1: AuthScreen measures the form while not tightened and the keyboard is closed, and tightens the gaps', () => {
  const SRC = read('screens/AuthScreen.js');
  assert.match(SRC, /import \{ authCompact \} from '\.\.\/lib\/authLayout'/);
  assert.match(SRC, /if \(!compact && kb\.kbHeight === 0\) natural\.current = h;/);
  assert.match(SRC, /if \(kb\.kbHeight === 0\) room\.current = e\.nativeEvent\.layout\.height;/);
  assert.match(SRC, /setCompact\(authCompact\(\{ naturalHeight: natural\.current, viewHeight: room\.current \}\)\)/);
  assert.match(SRC, /contentContainerStyle=\{\[s\.body, compact && s\.bodyCompact\]\}/);
  assert.match(SRC, /bodyCompact: \{ gap: 6 \}/);
  // a mode switch has another form height: measure again
  assert.match(SRC, /const switchMode = \(m\) => \{[^\n]*natural\.current = 0; setCompact\(false\);/);
});
