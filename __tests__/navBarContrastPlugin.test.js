'use strict';
// Android 3-button navigation, 2026-12-14: under every Modal sheet the nav-bar zone showed Android's contrast scrim
// (33,35,42 in dark) instead of the sheet colour. React Native's Modal (navigationBarTranslucent) calls
// Window.enableEdgeToEdge on its dialog window, which sets isNavigationBarContrastEnforced from the theme attribute
// android:enforceNavigationBarContrast; the Expo template sets it true on AppTheme. The plugin turns it off.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setNavBarContrast } = require('../plugins/withNavBarContrastOff');

const styles = () => ({ resources: { style: [{ $: { name: 'AppTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' }, item: [
  { $: { name: 'android:enforceNavigationBarContrast', 'tools:targetApi': '29' }, _: 'true' },
  { $: { name: 'colorPrimary' }, _: '@color/colorPrimary' }] }, { $: { name: 'Other' } }] } });

test('AppTheme enforceNavigationBarContrast becomes false, other items kept', () => {
  const out = setNavBarContrast(styles());
  const app = out.resources.style.find((x) => x.$.name === 'AppTheme');
  const hits = app.item.filter((i) => i.$.name === 'android:enforceNavigationBarContrast');
  assert.equal(hits.length, 1);
  assert.equal(hits[0]._, 'false');
  assert.ok(app.item.some((i) => i.$.name === 'colorPrimary'));
});

test('the item is added when the template has none, and running twice changes nothing more', () => {
  const s = styles();
  s.resources.style[0].item.shift();
  const once = setNavBarContrast(s);
  const twice = setNavBarContrast(once);
  const hits = twice.resources.style[0].item.filter((i) => i.$.name === 'android:enforceNavigationBarContrast');
  assert.equal(hits.length, 1);
  assert.equal(hits[0]._, 'false');
});

test('app.json lists the plugin', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app.json'), 'utf8'));
  assert.ok(cfg.expo.plugins.includes('./plugins/withNavBarContrastOff'));
});

// Review finding: with the contrast flag false React Native's enableEdgeToEdge no longer sets the nav-bar icon
// appearance (it only does inside "if (enforceNavigationBarContrast)"), so the icons followed the dialog theme default
// (white) on light sheets. AppTheme must carry windowLightNavigationBar from a bool that is true by day, false by night
// (the app's own light/dark setting reaches values-night through Appearance.setColorScheme -> AppCompat night mode).
const { navBarIconsXml, LIGHT_ICONS_BOOL } = require('../plugins/withNavBarContrastOff');

test('AppTheme sets windowLightNavigationBar from the bool, once, targetApi 27', () => {
  const twice = setNavBarContrast(setNavBarContrast(styles()));
  const hits = twice.resources.style[0].item.filter((i) => i.$.name === 'android:windowLightNavigationBar');
  assert.equal(hits.length, 1);
  assert.equal(hits[0]._, '@bool/' + LIGHT_ICONS_BOOL);
  assert.equal(hits[0].$['tools:targetApi'], '27');
});

test('the bool is true in values and false in values-night', () => {
  assert.match(navBarIconsXml(true), new RegExp('<bool name="' + LIGHT_ICONS_BOOL + '">true</bool>'));
  assert.match(navBarIconsXml(false), new RegExp('<bool name="' + LIGHT_ICONS_BOOL + '">false</bool>'));
});
