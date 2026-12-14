'use strict';
// Review finding (useKeyboardLift): on iOS keyboardDidChangeFrame also fires while the keyboard hides, carrying a
// positive height with screenY at or below the window's bottom edge (the keyboard parked off screen). Read as a
// usable frame it set a keyboard-tall lift with no keyboard. lib/keyboardFrame.isOffscreenFrame says to ignore it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isOffscreenFrame } = require('../lib/keyboardFrame');

test('a frame whose top is at or below the window bottom is off screen', () => {
  assert.equal(isOffscreenFrame({ screenY: 844, height: 336 }, 844), true);
  assert.equal(isOffscreenFrame({ screenY: 900, height: 336 }, 844), true);
});

test('a frame inside the window, or an unknown window / missing event, is not', () => {
  assert.equal(isOffscreenFrame({ screenY: 508, height: 336 }, 844), false);
  assert.equal(isOffscreenFrame({ screenY: 844, height: 336 }, 0), false);
  assert.equal(isOffscreenFrame({ height: 336 }, 844), false);
  assert.equal(isOffscreenFrame(null, 844), false);
});

test('the frame-change listener ignores an off-screen frame', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'components', 'useKeyboardLift.js'), 'utf8');
  assert.match(src, /'keyboardDidChangeFrame', \(e\) => \{\s*const ec = e && e\.endCoordinates;\s*if \(isOffscreenFrame\(ec, winHeight\.current\)\) return;/);
});
