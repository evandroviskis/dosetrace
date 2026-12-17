'use strict';
// Android 3-button navigation, 2026-12-14: the nav-bar icons came from @bool/dt_light_nav_bar_icons, which resolves by
// the PHONE's night mode, so phone dark + app Light gave pale icons on a light sheet (and the reverse). They must follow
// the app's RESOLVED theme on the activity window and on every Modal dialog window: light theme -> dark icons.
// A full-screen video sheet on a black surface (HowtoPlayer) is the exception: its window keeps pale icons in BOTH themes
// and the later re-applies (foreground, configuration change, theme change) leave it alone.
//
// Behaviour tests load the REAL modules/dt-exact-alarm/index.js and lib/navBarIcons.js under node with only
// react-native and expo-modules-core stubbed. Source pins remain ONLY where node cannot run the code: the Kotlin module
// (needs an Android process; proven on the emulator instead) and React components (no renderer in this repo).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const babel = require('@babel/core');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const KT = 'modules/dt-exact-alarm/android/src/main/java/expo/modules/dtexactalarm/DtExactAlarmModule.kt';

// A fresh copy of the bridge per case (it remembers the last style in module state).
function loadBridge({ os = 'android', native } = {}) {
  const file = path.join(ROOT, 'modules', 'dt-exact-alarm', 'index.js');
  const { code } = babel.transformSync(read('modules/dt-exact-alarm/index.js'), {
    filename: file, babelrc: false, configFile: false,
    plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
  });
  const fakes = {
    'react-native': { Platform: { OS: os } },
    'expo-modules-core': { requireOptionalNativeModule: () => native || null },
  };
  const m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  const realRequire = m.require.bind(m);
  m.require = (id) => (id in fakes ? fakes[id] : realRequire(id));
  m._compile(code, file);
  return m.exports;
}

function fakeNative(extra = {}) {
  const calls = [];
  return {
    calls,
    setNavigationIconsLight: (v) => { calls.push(['set', v]); return true; },
    pinNavigationIconsLight: (v) => { calls.push(['pin', v]); return true; },
    ...extra,
  };
}

test('the icon style follows the resolved theme: dark theme -> light icons, light theme -> dark icons', () => {
  const { navIconsLight } = require('../lib/navBarIcons');
  assert.equal(navIconsLight('dark'), true);
  assert.equal(navIconsLight('light'), false);
  assert.equal(navIconsLight(true), true);
  assert.equal(navIconsLight(false), false);
});

test('bridge without the native module (iPhone, Expo Go, older binary): every call is a harmless false', () => {
  for (const b of [loadBridge({ os: 'ios', native: fakeNative() }), loadBridge({ native: null }), loadBridge({ native: {} })]) {
    assert.equal(b.setNavigationIconsLight(true), false);
    assert.equal(b.reapplyNavigationIcons(), false);
    assert.equal(b.pinNavigationIconsLight(true), false);
  }
});

test('bridge: reapply before any style was set does nothing; afterwards it sends the LAST style again', () => {
  const n = fakeNative();
  const b = loadBridge({ native: n });
  assert.equal(b.reapplyNavigationIcons(), false);
  assert.deepEqual(n.calls, []);
  assert.equal(b.setNavigationIconsLight(true), true);
  assert.equal(b.reapplyNavigationIcons(), true);
  b.setNavigationIconsLight(false);
  b.reapplyNavigationIcons();
  assert.deepEqual(n.calls, [['set', true], ['set', true], ['set', false], ['set', false]]);
});

test('bridge: a native failure never throws', () => {
  const boom = () => { throw new Error('native'); };
  const b = loadBridge({ native: fakeNative({ setNavigationIconsLight: boom, pinNavigationIconsLight: boom }) });
  assert.equal(b.setNavigationIconsLight(true), false);
  assert.equal(b.reapplyNavigationIcons(), false);
  assert.equal(b.pinNavigationIconsLight(false), false);
});

test('bridge override: pinning a sheet sends the pin and leaves the remembered theme style untouched', () => {
  const n = fakeNative();
  const b = loadBridge({ native: n });
  b.setNavigationIconsLight(false); // Light theme: dark icons
  n.calls.length = 0;
  assert.equal(b.pinNavigationIconsLight(true), true); // the video sheet
  b.reapplyNavigationIcons(); // a later reapply still carries the THEME style (the native side skips the pinned window)
  assert.deepEqual(n.calls, [['pin', true], ['set', false]]);
});

test('sheet shown: a normal sheet re-applies the theme style; navIcons "light"/"dark" pins that window instead', () => {
  const { onSheetShown } = require('../lib/navBarIcons');
  const run = (navIcons) => {
    const seen = [];
    onSheetShown(navIcons, { reapplyNavigationIcons: () => seen.push('reapply'), pinNavigationIconsLight: (v) => seen.push(['pin', v]) });
    return seen;
  };
  assert.deepEqual(run(undefined), ['reapply']);
  assert.deepEqual(run(null), ['reapply']);
  assert.deepEqual(run('theme'), ['reapply']);
  assert.deepEqual(run('light'), [['pin', true]]);
  assert.deepEqual(run('dark'), [['pin', false]]);
});

// --- Pins: node cannot run React components or the Kotlin module ---------------------------------------------------

test('PIN (React component): the theme provider pushes the icon style whenever the resolved theme changes', () => {
  const t = read('lib/theme.js');
  assert.match(t, /import \{[^}]*setNavigationIconsLight[^}]*\} from '\.\.\/modules\/dt-exact-alarm'/);
  assert.match(t, /import \{[^}]*navIconsLight[^}]*\} from '\.\/navBarIcons'/);
  assert.match(t, /useEffect\(\(\) => \{[^}]*setNavigationIconsLight\(navIconsLight\(isDark\)\)[^}]*\}, \[isDark\]\)/);
});

test('PIN (React component): every sheet runs onSheetShown with its navIcons prop and never hands the prop to React Native', () => {
  const m = read('components/PresenceModal.js');
  assert.match(m, /onSheetShown\(navIcons, \{ reapplyNavigationIcons, pinNavigationIconsLight \}\)/);
  assert.match(m, /function Modal\(\{ children, navIcons, root, surface = 'raised', \.\.\.props \}\)/);
  assert.match(m, /onShow=\{onShow\}/);
});

test('PIN (React component): the full-screen video sheet (black surface in both themes) keeps light icons', () => {
  const h = read('components/HowtoPlayer.js');
  assert.match(h, /<Modal visible=\{!!video\} animationType="fade"[^>]*navIcons="light"/);
});

test('PIN (Kotlin): the native module applies the style to the activity window and its own windows only, one writer', () => {
  const k = read(KT);
  assert.match(k, /Function\("setNavigationIconsLight"\)/);
  assert.match(k, /Function\("pinNavigationIconsLight"\)/);
  assert.match(k, /WindowInspector\.getGlobalWindowViews\(\)/);
  assert.match(k, /OnActivityEntersForeground \{[\s\S]{0,160}reapplyNavIcons\(\)/); // back from the background
  assert.match(k, /onConfigurationChanged\(newConfig: Configuration\) \{[^}]*reapplyNavIcons\(\)/); // rotation / fold
  assert.match(k, /applyBarIcons\(root, !light, true\)[\s\S]*root\.windowInsetsController\?\.setSystemBarsAppearance/);
  // fix 4: one failing window never stops the others; only windows of OUR activity; the stored value is visible across threads
  assert.match(k, /for \(root in windowRoots\(\)\) \{\s*try \{[\s\S]*\} catch \(e: Throwable\)/);
  assert.match(k, /!isOurWindow\(root, activity\)\) continue/);
  assert.match(k, /private fun isOurWindow[\s\S]*\.token/); // a dialog's decor context never unwraps to the Activity (emulator 2026-12-14): the shared window token does
  assert.match(k, /@Volatile private var navIconsLight: Boolean\? = null/);
  // a pinned sheet window is skipped by every later re-apply
  assert.match(k, /pinnedRoots/);
  assert.match(k, /if \(pinnedRoots\.containsKey\(root\)\) continue/);
});

test('PIN (Kotlin): no hidden-API reflection is left (fix 2); Android 8-9 touch the activity window only', () => {
  const k = read(KT);
  assert.doesNotMatch(k, /WindowManagerGlobal/);
  assert.doesNotMatch(k, /isAccessible/);
  assert.doesNotMatch(k, /Class\.forName/);
});

test('PIN (Kotlin): setWindowBackground no longer writes the nav-icon flag from luminance (fix 3); background, API<29 bar colour and contrast-off stay', () => {
  const k = read(KT);
  const body = k.slice(k.indexOf('Function("setWindowBackground")'), k.indexOf('private var appLocaleTag'));
  assert.doesNotMatch(body, /luminance/);
  assert.doesNotMatch(body, /APPEARANCE_LIGHT_NAVIGATION_BARS/);
  assert.doesNotMatch(body, /SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR/);
  assert.match(body, /window\.setBackgroundDrawable\(ColorDrawable\(c\)\)/);
  assert.match(body, /SDK_INT < Build\.VERSION_CODES\.Q\) window\.navigationBarColor = c/);
  assert.match(body, /window\.isNavigationBarContrastEnforced = false/);
});

test('PIN (build plugin): the dark band stays gone, the plugin still turns the contrast scrim off', () => {
  const p = read('plugins/withNavBarContrastOff.js');
  assert.match(p, /enforceNavigationBarContrast/);
  assert.match(p, /'false'/);
});
