// Expo SDK upgrade 54 -> 58 (2026-11-28): since SDK 56 Expo replaces the global fetch with expo/fetch
// (a different native network stack) unless EXPO_PUBLIC_USE_RN_FETCH is set when the bundle is built.
// Every network call of the app goes through the global fetch: sign-in and the session refresh
// (lib/supabase via lib/authFetch), the sync of every user's data, the AI calls, and the Android
// background refresh (lib/bgSafeFetch wraps it). The upgrade keeps React Native's fetch, the one all of
// that was built and tested on; moving to expo/fetch is its own change, with its own device test.
// The flag is set in metro.config.js, so it holds for EAS builds, EAS updates (expo export) and the
// dev server alike (an eas.json env would miss EAS updates, a .env file is git-ignored).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

test('Expo still reads EXPO_PUBLIC_USE_RN_FETCH before it installs expo/fetch as the global fetch', () => {
  const rt = fs.readFileSync(path.join(ROOT, 'node_modules/expo/src/winter/runtime.native.ts'), 'utf8');
  assert.match(rt, /process\.env\.EXPO_PUBLIC_USE_RN_FETCH === '1'/);
  assert.match(rt, /if \(!useRnFetch\) \{[\s\S]*?install\('fetch'/);
});

test('metro.config.js sets the flag before Metro starts, and is otherwise Expo\'s default config', () => {
  const file = path.join(ROOT, 'metro.config.js');
  assert.ok(fs.existsSync(file), 'metro.config.js');
  const before = process.env.EXPO_PUBLIC_USE_RN_FETCH;
  delete process.env.EXPO_PUBLIC_USE_RN_FETCH;
  try {
    const src = fs.readFileSync(file, 'utf8');
    assert.match(src, /process\.env\.EXPO_PUBLIC_USE_RN_FETCH = '1';/);
    assert.match(src, /module\.exports = getDefaultConfig\(__dirname\);/);
    // Run only the flag line (loading Expo's Metro config needs the whole toolchain).
    new Function('process', src.split('\n').filter((l) => /EXPO_PUBLIC_USE_RN_FETCH = /.test(l)).join('\n'))(process);
    assert.equal(process.env.EXPO_PUBLIC_USE_RN_FETCH, '1');
  } finally {
    if (before === undefined) delete process.env.EXPO_PUBLIC_USE_RN_FETCH; else process.env.EXPO_PUBLIC_USE_RN_FETCH = before;
  }
});
