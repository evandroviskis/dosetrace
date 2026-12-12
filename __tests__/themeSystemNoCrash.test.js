'use strict';
// Found 2026-12-03 on the dt1 emulator (release APK, RN 0.88.1): with the theme set to "Sistema" the app
// crashed at every launch ("DoseTrace keeps stopping"): lib/theme applyNative called
// Appearance.setColorScheme(null), and RN 0.88's Android AppearanceModule.setColorScheme(style: String) throws
// a NullPointerException on null (logcat: AppearanceModule.setColorScheme ... getClass() on a null object
// reference), which expo-updates' error recovery turns into a crash. RN 0.88 takes 'auto' (or 'unspecified')
// to follow the system on both platforms.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'theme.js'), 'utf8');

test('TSC-1: "Sistema" hands the theme back to the phone with setColorScheme(\'auto\'), never null', () => {
  const fn = src.slice(src.indexOf('function applyNative'), src.indexOf('function setMode'));
  assert.ok(fn.length > 0, 'applyNative found');
  assert.match(fn, /Appearance\.setColorScheme\(nativeSchemeArg\(m\)\)/);
  assert.equal(require('../lib/themeScheme').nativeSchemeArg('system'), 'auto');
  assert.doesNotMatch(fn, /setColorScheme\(\s*null|\? null :/);
});

test('TSC-2: the RN in use accepts \'auto\' natively on Android (and null is not a case there)', () => {
  const kt = (() => {
    const base = path.join(__dirname, '..', 'node_modules', 'react-native', 'ReactAndroid');
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { const r = walk(p); if (r) return r; } else if (e.name === 'AppearanceModule.kt') return p;
      }
      return null;
    };
    try { return walk(base); } catch { return null; }
  })();
  if (!kt) return; // node_modules without the Android sources: nothing to check
  const k = fs.readFileSync(kt, 'utf8');
  assert.match(k, /"auto",?\s*\n?\s*"unspecified"\s*->|"auto"\s*->/);
  assert.match(k, /setColorScheme\(style: String\)/, 'a non-null String: null throws');
});
