'use strict';
// Injection-site sheet (iPhone 2026-12-13, F3): the "Mais tempo sem uso no seu registro" hint and the
// selection summary sat at the foot of the scrolling figure/list, so the viewport edge cut the hint in
// half. They are a fixed block under the scroll, always fully visible.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');

const SRC = read('screens/components/BodyMapModal.js');
const scrollEnd = SRC.indexOf('</ScrollView>');
const inScroll = SRC.slice(SRC.indexOf('<ScrollView'), scrollEnd);
const after = SRC.slice(scrollEnd, SRC.indexOf('{/* Disclaimer */}'));

test('F3: the longest-unused hint and the summary are outside the ScrollView, above the disclaimer', () => {
  for (const frag of ["t('bodymap_longest_in_log')", 'selectedNames.join']) {
    assert.ok(!inScroll.includes(frag), `scroll lacks ${frag}`);
    assert.ok(after.includes(frag), `fixed block has ${frag}`);
  }
});
