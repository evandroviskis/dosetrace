'use strict';
// Android 3-button navigation, 2026-12-14: the nav-bar icons came from @bool/dt_light_nav_bar_icons, which resolves by
// the PHONE's night mode, so phone dark + app Light gave pale icons on a light sheet (and the reverse). They must follow
// the app's RESOLVED theme on the activity window and on every Modal dialog window: light theme -> dark icons.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const KT = 'modules/dt-exact-alarm/android/src/main/java/expo/modules/dtexactalarm/DtExactAlarmModule.kt';

test('the icon style follows the resolved theme: dark theme -> light icons, light theme -> dark icons', () => {
  const { navIconsLight } = require('../lib/navBarIcons');
  assert.equal(navIconsLight('dark'), true);
  assert.equal(navIconsLight('light'), false);
  assert.equal(navIconsLight(true), true);
  assert.equal(navIconsLight(false), false);
});

test('the theme provider pushes the icon style whenever the resolved theme changes', () => {
  const t = read('lib/theme.js');
  assert.match(t, /import \{[^}]*setNavigationIconsLight[^}]*\} from '\.\.\/modules\/dt-exact-alarm'/);
  assert.match(t, /import \{[^}]*navIconsLight[^}]*\} from '\.\/navBarIcons'/);
  assert.match(t, /useEffect\(\(\) => \{[^}]*setNavigationIconsLight\(navIconsLight\(isDark\)\)[^}]*\}, \[isDark\]\)/);
});

test('every sheet re-applies the icon style when it is shown, after React Native set up its window', () => {
  const m = read('components/PresenceModal.js');
  assert.match(m, /import \{[^}]*reapplyNavigationIcons[^}]*\} from '\.\.\/modules\/dt-exact-alarm'/);
  assert.match(m, /onShow=\{/);
  assert.match(m, /reapplyNavigationIcons\(\)/);
});

test('the JS bridge is a no-op without the native module and remembers the last style', () => {
  const j = read('modules/dt-exact-alarm/index.js');
  assert.match(j, /export function setNavigationIconsLight\(/);
  assert.match(j, /export function reapplyNavigationIcons\(/);
  assert.match(j, /Native\.setNavigationIconsLight/);
});

test('the native module applies it to the activity window and to every window of the process', () => {
  const k = read(KT);
  assert.match(k, /Function\("setNavigationIconsLight"\)/);
  assert.match(k, /WindowInspector\.getGlobalWindowViews\(\)/);
  assert.match(k, /WindowManagerGlobal/); // Android 8-9 have no WindowInspector
  assert.match(k, /OnActivityEntersForeground \{[\s\S]{0,160}reapplyNavIcons\(\)/); // back from the background
  assert.match(k, /onConfigurationChanged\(newConfig: Configuration\) \{[^}]*reapplyNavIcons\(\)/); // rotation / fold
  assert.match(k, /applyNavIcons\(root, !light\)[\s\S]*root\.windowInsetsController\?\.setSystemBarsAppearance/);
});

test('the dark band stays gone: the plugin still turns the contrast scrim off', () => {
  const p = read('plugins/withNavBarContrastOff.js');
  assert.match(p, /enforceNavigationBarContrast/);
  assert.match(p, /'false'/);
});

test('Android 8-9: the navigation bar takes the ground colour (a transparent bar is drawn light there, pale icons vanished on it in a dark theme)', () => {
  const k = read(KT);
  assert.match(k, /Function\("setWindowBackground"\)[\s\S]*SDK_INT < Build\.VERSION_CODES\.Q\) window\.navigationBarColor = c/);
});
