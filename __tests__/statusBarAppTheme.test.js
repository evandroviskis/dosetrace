// Expo SDK 58 regression (simulator test 2026-11-29): the generated Info.plist now has
// UIViewControllerBasedStatusBarAppearance = true, so <StatusBar style={isDark ? 'light' : 'dark'} />
// in App.js does nothing and the bar follows the PHONE's theme, not the app's: app Escuro on a light
// phone showed dark text on a dark background, app Claro on a dark phone white text on a light
// background. The 1.3.1 binary had false. app.json must pin it to false so every prebuild keeps the
// app in charge of the status bar in both themes.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const app = require(path.join(__dirname, '..', 'app.json'));

test('iOS status bar follows the app theme (UIViewControllerBasedStatusBarAppearance is false)', () => {
  const plist = (app.expo.ios && app.expo.ios.infoPlist) || {};
  assert.equal(plist.UIViewControllerBasedStatusBarAppearance, false);
});

test('App.js still drives the status bar style from the app theme', () => {
  const src = require('node:fs').readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.match(src, /<StatusBar style=\{isDark \? 'light' : 'dark'\} \/>/);
});
