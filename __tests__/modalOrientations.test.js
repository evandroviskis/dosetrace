'use strict';
// Found 2026-12-17 (iPhone simulator, dark): with the app in landscape, opening any sheet turned the whole screen back to
// portrait, and a phone turned while a sheet was open stayed portrait. React Native's Modal on iOS supports portrait only
// unless told otherwise, and the topmost window decides the orientation of the whole interface. app.json allows every
// orientation (orientation "default"), so every window must too. Every <Modal comes from PresenceModal, so one place.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('PresenceModal lets its native Modal rotate to every orientation the app allows', () => {
  const pm = read('components/PresenceModal.js');
  const m = pm.match(/supportedOrientations=\{(\w+)\}/);
  assert.ok(m, 'PresenceModal passes supportedOrientations to the native Modal');
  for (const o of ['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']) {
    assert.ok(pm.includes(`'${o}'`), `${o} is allowed`);
  }
});

test('the app itself is not locked to portrait', () => {
  const app = JSON.parse(read('app.json'));
  assert.equal(app.expo ? app.expo.orientation : app.orientation, 'default');
});

test('no call site narrows the orientations of a window', () => {
  const dirs = ['screens', 'screens/components', 'components'];
  for (const d of dirs) {
    for (const f of fs.readdirSync(path.join(__dirname, '..', d)).filter((x) => x.endsWith('.js'))) {
      assert.ok(!/supportedOrientations/.test(read(`${d}/${f}`)) || f === 'PresenceModal.js', `${d}/${f} sets supportedOrientations`);
    }
  }
});
