'use strict';
// 2026-12-06 (visual check of the clinical-safety copy, iPhone 17 Pro Max, de/pt, both themes):
// (1) Progress plan bars broke "· 2.509 unter dem" / "Ziel" — the difference now moves to the next line whole
//     (non-breaking spaces inside it and after the dot);
// (2) the paywall preview showed "2,780" in German and Portuguese next to "2.540": the estimated value is grouped
//     in the app language like the other numbers.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');

test('the plan bar difference never splits across lines', () => {
  const src = read('screens/components/PlanBars.js');
  assert.match(src, /·\\u00A0\$\{nbsp\(p\.diff\)\}/);
  assert.match(src, /const nbsp = \(s\) => String\(s\)\.replace\(\/ \/g, '\\u00A0'\)/);
});

test('the paywall preview groups the estimated value in the app language', () => {
  const src = read('components/FeaturePreviews.js');
  assert.doesNotMatch(src, />2,780</);
  assert.match(src, /\{groupNum\(2780, sep, min\)\}/);
});
