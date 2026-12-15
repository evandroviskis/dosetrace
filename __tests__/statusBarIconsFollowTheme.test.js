'use strict';
// Android 13 (API 33), 3-button navigation, 2026-12-15: phone dark + app Light, the full-screen Language sheet showed
// WHITE status-bar icons on the white sheet. A Modal is its own dialog window; since API 31 the dialog no longer
// inherits the activity's light-status flag, it takes the PHONE's night mode (API 30 copied the activity's flags, which
// hid the defect). The status-bar icons of every sheet window must follow the app's RESOLVED theme exactly like the
// navigation-bar icons (same native writer, same bridge): light theme -> dark icons, dark theme -> pale icons, in both
// mismatch directions, re-applied on theme change, foreground, rotation and fold. The video sheet pins pale icons.
//
// Node cannot run the Kotlin module (proven on the emulators instead), so the module is pinned by source; the JS side
// is behaviour-tested through the real bridge.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const KT = read('modules/dt-exact-alarm/android/src/main/java/expo/modules/dtexactalarm/DtExactAlarmModule.kt');

// The body of the one function that writes the bar icons on a window.
function writer() {
  const i = KT.indexOf('private fun applyBarIcons');
  assert.ok(i > 0, 'one writer applyBarIcons exists');
  return KT.slice(i);
}

test('Kotlin: the single writer sets the status-bar icon appearance on API 30+ and the flag below', () => {
  const w = writer();
  assert.match(w, /APPEARANCE_LIGHT_STATUS_BARS/);
  assert.match(w, /SYSTEM_UI_FLAG_LIGHT_STATUS_BAR/);
  // the navigation bar is still written by the same function (one writer)
  assert.match(w, /APPEARANCE_LIGHT_NAVIGATION_BARS/);
  assert.match(w, /SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR/);
  assert.doesNotMatch(KT, /\bapplyNavIcons/); // renamed everywhere: no second writer left behind
});

test('Kotlin: sheet windows get the status icons, the activity window is left to expo-status-bar (the app theme drives it)', () => {
  // every re-apply (theme change, foreground, rotation / fold) loops the sheet windows with the status icons on
  assert.match(KT, /applyBarIcons\(root, !light, true\)/);
  assert.match(KT, /applyBarIcons\(activity\.window\.decorView, !light, false\)/);
  assert.match(KT, /private fun applyBarIcons\(root: View, darkIcons: Boolean, status: Boolean\)/);
});

test('Kotlin: the pinned video sheet pins BOTH bars pale and later re-applies still skip it', () => {
  assert.match(KT, /pinnedRoots\[root\] = true\s*applyBarIcons\(root, !isLightIcons, true\)/);
  assert.match(KT, /if \(pinnedRoots\.containsKey\(root\)\) continue/);
});

test('the phone scheme never decides the icon colour: the one bridge call is fed by the resolved in-app theme', () => {
  const t = read('lib/theme.js');
  assert.match(t, /useEffect\(\(\) => \{[^}]*setNavigationIconsLight\(navIconsLight\(isDark\)\)[^}]*\}, \[isDark\]\)/);
  // the sheet re-applies after React Native has set its window up, and pins only when navIcons says so
  const m = read('components/PresenceModal.js');
  assert.match(m, /onSheetShown\(navIcons, \{ reapplyNavigationIcons, pinNavigationIconsLight \}\)/);
});

test('video player: light icons over black in both themes, nothing else pins', () => {
  const h = read('components/HowtoPlayer.js');
  assert.match(h, /navIcons="light"/);
  assert.match(h, /<StatusBar style="light" \/>/);
  for (const f of ['screens', 'components']) {
    for (const file of fs.readdirSync(path.join(ROOT, f), { recursive: true })) {
      if (!String(file).endsWith('.js') || String(file).endsWith('HowtoPlayer.js')) continue;
      assert.doesNotMatch(read(path.join(f, String(file))), /navIcons=/, `${file} must not pin its own icons`);
    }
  }
});

test('every Modal in the app is the PresenceModal wrapper (so every sheet window gets the icon style)', () => {
  for (const f of ['screens', 'components']) {
    for (const file of fs.readdirSync(path.join(ROOT, f), { recursive: true })) {
      if (!String(file).endsWith('.js') || String(file).endsWith('PresenceModal.js')) continue;
      assert.doesNotMatch(read(path.join(f, String(file))), /import[^;]*\bModal\b[^;]*from 'react-native'/, `${file} imports the raw Modal`);
    }
  }
});
