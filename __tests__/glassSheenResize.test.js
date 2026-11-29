// Duo simulator 2026-11-29 (Expo SDK 58, react-native-svg 15.16, iOS 27.2): the glass bar's sheen and
// the lens sheen kept the size they had on the closed screen after the Duo was opened, so the light
// band covered only the left ~47% of the bar and part of the lens. The Svg was sized by style alone
// (absoluteFill, no width/height), and the native SVG view did not redraw its 100% rect when its
// frame grew. The sheen is now drawn at the measured size, so a fold, an unfold or a rotation
// redraws it at the new size.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const bar = fs.readFileSync(path.join(__dirname, '..', 'components/GlassTabBar.js'), 'utf8');

test('the sheen Svg takes its width and height as numbers, not only from the style', () => {
  const sheen = bar.slice(bar.indexOf('function Sheen('), bar.indexOf('\n}\n', bar.indexOf('function Sheen(')));
  assert.match(sheen, /function Sheen\(\{ id, color, strength, radius, width, height \}\)/);
  assert.match(sheen, /<Svg pointerEvents="none" width=\{width\} height=\{height\} style=\{StyleSheet\.absoluteFill\}>/);
  assert.match(sheen, /<Rect x="0" y="0" width=\{width\} height=\{height\}/);
});

test('the bar sheen follows the measured bar width, the lens sheen the measured tab width', () => {
  assert.match(bar, /<Sheen id="glassBarSheen" color=\{c\.glassSheen\} strength=\{isDark \? 0\.14 : 0\.85\} radius=\{room\.barHeight \/ 2\} width=\{w\} height=\{room\.barHeight\} \/>/);
  assert.match(bar, /<Sheen id="glassLensSheen" color=\{c\.glassSheen\} strength=\{isDark \? 0\.22 : 1\} radius=\{lensH \/ 2\} width=\{tabW\} height=\{lensH\} \/>/);
});
