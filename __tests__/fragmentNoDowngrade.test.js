'use strict';
// Council 1.3.2 (QA, 2026-12-03): the androidx.fragment 1.6.1 pin (plugins/withFragmentPin, 2026-11-26, SDK 54)
// now FORCED A DOWNGRADE: on Expo 58 react-native-screens 4.30.1 and expo-video 58 are built against
// fragment 1.8.9 (NoSuchMethodError risk). Measured on the Fold emulator open and folded, with and without
// the pin (same source): no relayout of the app window, the video picture shows in both (scratchpad
// fragpin, 2026-12-03). The 11-26 storm matches the Android locale loop fixed in b3ff5031. The pin is
// removed; the S25/Fold handleResized check runs on the EAS binary before promotion (device list P2-17).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('no plugin forces an older androidx.fragment than the libraries were built for', () => {
  const app = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app.json'), 'utf8'));
  const names = app.expo.plugins.map((p) => (Array.isArray(p) ? p[0] : p));
  assert.ok(!names.includes('./plugins/withFragmentPin'), 'the 1.6.1 pin is gone');
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'plugins', 'withFragmentPin.js')), 'rebuild = replace: no dead plugin');
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'plugins'))) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'plugins', f), 'utf8'), /androidx\.fragment:fragment:1\.6/, f);
  }
});
