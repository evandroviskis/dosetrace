'use strict';
// iOS walk 10: Settings > Appearance "System" did not follow the simulator's dark mode until "Dark" was forced.
// Besides useColorScheme, the provider listens to Appearance changes, re-reads the system scheme when the app
// comes back to the front and right after the mode goes back to "System" (after a forced mode, the hook value
// can stay stale on the native side), so the theme always follows the phone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'theme.js'), 'utf8');

test('the provider keeps one live system scheme fed by the hook, the Appearance listener, app focus and the switch back to System', () => {
  assert.match(src, /const \[liveScheme, setLiveScheme\] = useState\(\(\) => \{ try \{ return Appearance\.getColorScheme\(\); \} catch \{ return null; \} \}\);/);
  assert.match(src, /useEffect\(\(\) => \{ if \(systemScheme\) setLiveScheme\(systemScheme\); \}, \[systemScheme\]\);/);
  assert.match(src, /Appearance\.addChangeListener\(\(\{ colorScheme \}\) => setLiveScheme\(colorScheme\)\)/);
  assert.match(src, /AppState\.addEventListener\('change', \(st\) => \{ if \(st !== 'active'\) return; if \(modeRef\.current === 'system'\) applyNative\('system'\); rereadSoon\(\); \}\)/);
  assert.match(src, /function setMode\(m\) \{[\s\S]*if \(m === 'system'\) rereadSoon\(\);/);
  assert.match(src, /const effective = effectiveScheme\(\{ mode, live: liveScheme, hook: systemScheme \}\);/);
});

test('pure rules: a chosen mode is never changed by the phone; system follows the latest live reading, then the hook', () => {
  const T = require('../lib/themeScheme');
  assert.equal(T.nativeSchemeArg('light'), 'light');
  assert.equal(T.nativeSchemeArg('dark'), 'dark');
  assert.equal(T.nativeSchemeArg('system'), 'auto', 'system removes the pin (never null)');
  assert.equal(T.effectiveScheme({ mode: 'light', live: 'dark', hook: 'dark' }), 'light');
  assert.equal(T.effectiveScheme({ mode: 'dark', live: 'light', hook: 'light' }), 'dark');
  assert.equal(T.effectiveScheme({ mode: 'system', live: 'dark', hook: 'light' }), 'dark', 'the live reading wins');
  assert.equal(T.effectiveScheme({ mode: 'system', live: null, hook: 'dark' }), 'dark', 'no live reading: the hook');
  assert.equal(T.effectiveScheme({ mode: 'system', live: 'unspecified', hook: 'dark' }), 'dark', 'a reading that is not light/dark is ignored');
  assert.equal(T.effectiveScheme({ mode: 'system' }), 'light');
  assert.ok(T.REREAD_DELAYS_MS.length >= 3 && T.REREAD_DELAYS_MS[0] === 0, 'the system scheme is re-read right away and a few times later');
});

test('after the mode goes back to System the pin is removed again on every return to the app (a stale light pin cannot stay)', () => {
  assert.match(src, /modeRef\.current = m;\s*applyNative\(m\);/);
  assert.match(src, /if \(v === 'system'\) rereadSoon\(\)/);
});
