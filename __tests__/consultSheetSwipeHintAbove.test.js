'use strict';
// iOS proof 2026-12-18 (Duo): in "Folha para a consulta" the preview cut the last column ("Reme") at the paper's right
// edge and the sideways-swipe hint sat BELOW a long table, out of sight, so the cut looked like a defect. One behaviour on
// both platforms: the table scrolls sideways and the hint stands ABOVE the table, where the cut column is seen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'components', 'InsulinConsultSheet.js'), 'utf8');

test('the sideways-swipe hint is drawn before (above) the scrolling table', () => {
  const hint = src.indexOf("t('ins_cs_swipe')");
  const table = src.indexOf('<Animated.ScrollView horizontal');
  assert.ok(hint > 0 && table > 0, 'both exist');
  assert.ok(hint < table, 'the hint comes first');
  assert.equal(src.split("t('ins_cs_swipe')").length - 1, 1, 'one hint only');
});

test('the hint still shows only when the table overflows', () => {
  assert.match(src, /px\.total > tableW \+ 1 \? \(\s*<WholeWordText style=\{s\.pSwipe\}[^>]*>\{t\('ins_cs_swipe'\)\}/);
});
