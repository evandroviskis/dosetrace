'use strict';
// AS-27 / AS-18 on the Fold (Fold emulator fold7 open, 2026-12-03): an "Entenda os números" hit ("metabolismo")
// opened Progress with the item expanded and marked, but the page stopped at "Seus números". Logged on the
// emulator: the landing scrolled (animated) to the block's place measured BEFORE the saved numbers were drawn
// (y 75), then the block moved to y 2092 and the follow-up scroll was not animated. On Android a plain scrollTo
// does not stop a running smooth scroll (ReactScrollView.scrollTo leaves the fling animator running), so the
// smooth scroll to y 75 won. The iPhone does not have that animator, so it landed right.
// Fix: the landing waits until the page stops laying out (a short quiet time after the last layout), and a
// follow-up move is a smooth scroll too (it replaces the running one on Android).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const code = fs.readFileSync(path.join(__dirname, '..', 'screens/components/CalculatorSection.js'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const effect = code.slice(code.indexOf('const landedRef = useRef(null);'), code.indexOf('}, [landFocus, landKey, loaded, partTick, rcY]);'));

test('AS-27 Fold: the search landing waits for the page to stop laying out', () => {
  assert.ok(effect.length > 200, 'landing effect found');
  assert.match(code, /const LAND_SETTLE_MS = \d+;/);
  // Every layout change (partTick, rcY) restarts the wait; the scroll happens once, after the quiet time.
  assert.match(effect, /clearTimeout\(landTimer\.current\);\s*landTimer\.current = setTimeout\(\(\) => \{/);
  assert.match(effect, /\}, LAND_SETTLE_MS\);/);
  // The page leaving cancels a pending landing.
  assert.match(code, /useEffect\(\(\) => \(\) => clearTimeout\(landTimer\.current\), \[\]\);/);
});

test('AS-27 Fold: a landing that must move again is a smooth scroll (never a plain scrollTo under a running one)', () => {
  assert.doesNotMatch(effect, /animated: false/);
  assert.match(effect, /scrollRef\.current\.scrollTo\(\{ y: Math\.max\(0, yNow - 8\), animated: true \}\)/);
});
