'use strict';
// Council 1.3.2 (UI): "Suas refeições" drew its remove control as a text "x" glyph and its primary
// button smaller than the app's primary button. The remove control is the vector close icon (theme
// token ink3) and the button matches AuthScreen's primary button (minHeight, radius, text size).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const SRC = read('screens', 'components', 'MealTimesSheet.js');
const AUTH = read('screens', 'AuthScreen.js');
const style = (src, name) => {
  const m = new RegExp(`\\n\\s+${name}: \\{([^}]*)\\}`).exec(src);
  assert.ok(m, `${name} style exists`);
  return m[1];
};
const num = (body, prop) => { const m = new RegExp(`${prop}: (\\d+)`).exec(body); return m ? Number(m[1]) : null; };

test('MTS-1: the remove control is the close icon, never a text glyph; label and role kept', () => {
  assert.doesNotMatch(SRC, /×/, 'no text glyph');
  assert.doesNotMatch(SRC, /tmRemoveText/, 'its text style is gone');
  assert.match(SRC, /import FeatureIcon from '\.\.\/\.\.\/components\/FeatureIcon'/);
  const at = SRC.indexOf('onPress={() => removeMeal(i)}');
  assert.ok(at > 0);
  const ctl = SRC.slice(at, SRC.indexOf('</TouchableOpacity>', at));
  assert.match(ctl, /accessibilityRole="button"/);
  assert.match(ctl, /accessibilityLabel=\{t\('meal_remove'\)\.replace\('\{meal\}', label\(m\)\)\}/);
  assert.match(ctl, /<FeatureIcon name="close" size=\{16\} color=\{c\.ink3\} \/>/);
});

test('MTS-2: the primary button matches the app primary button (AuthScreen primaryBtn)', () => {
  const auth = style(AUTH, 'primaryBtn');
  const authText = style(AUTH, 'primaryBtnText');
  const btn = style(SRC, 'btn');
  const btnText = style(SRC, 'btnText');
  assert.equal(num(btn, 'minHeight'), num(auth, 'minHeight'));
  assert.equal(num(btn, 'minHeight'), 52);
  assert.equal(num(btn, 'borderRadius'), num(auth, 'borderRadius'));
  assert.equal(num(btnText, 'fontSize'), num(authText, 'fontSize'));
  assert.match(btn, /backgroundColor: c\.act/);
  assert.match(btnText, /color: c\.onAct/);
});
