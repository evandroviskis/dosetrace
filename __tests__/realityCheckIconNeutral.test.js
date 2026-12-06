'use strict';
// 2026-12-06 (founder "1 a", panel bc2f7d25 / 37a6cb25, design docs/design/icone-numeros-reais.html): the reality
// check no longer wears the GLP-1 balance (type_glp1, the GLP-1 mark on the compound step), which beside weight and
// energy suggested the medicine as the cause. It uses calc_trend, already Progress's icon and the reality-check
// preview's on the paywall. type_glp1 stays only where it means GLP-1.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');

test('the reality check alert and card use the Progress trend icon, not the GLP-1 mark', () => {
  const today = read('screens/TodayScreen.js');
  assert.match(today, /id: 'reality_check', iconName: 'calc_trend'/);
  const calc = read('screens/components/CalculatorSection.js');
  const head = calc.slice(calc.indexOf('const rcHead'), calc.indexOf('const howRow'));
  assert.match(head, /<FeatureIcon name="calc_trend"/);
  assert.doesNotMatch(head, /type_glp1/);
  for (const f of ['screens/TodayScreen.js', 'screens/components/CalculatorSection.js']) assert.doesNotMatch(read(f), /type_glp1/, f);
});
