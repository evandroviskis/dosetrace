'use strict';
// Founder 2026-12-13: every pinned footer keeps its buttons fully above the system bar (gesture bar or the
// 3-button navigation bar, with or without the keyboard) and not glued to the bottom edge: the bar's real
// inset plus a comfortable gap (24 dp; before 4 to 8).
const test = require('node:test');
const assert = require('node:assert/strict');
const { FOOTER_GAP, footerBottomPad } = require('../lib/footerGap');
const { read } = require('./helpers/extractFn');

test('footer bottom = real inset + gap: gesture bar 24, 3-button bar 48, iPhone home indicator 34, none 0', () => {
  assert.equal(FOOTER_GAP, 24);
  assert.equal(footerBottomPad(24), 48);
  assert.equal(footerBottomPad(48), 72);
  assert.equal(footerBottomPad(34), 58);
  assert.equal(footerBottomPad(0), 24);
  assert.equal(footerBottomPad(undefined), 24);
});

test('every pinned footer style takes its bottom padding from FOOTER_GAP (inset comes from the safe-area page)', () => {
  const cases = [
    ['screens/AuthScreen.js', /  footer: \{[^\n]*paddingBottom: FOOTER_GAP/],
    ['screens/EntryOfferScreen.js', /  footer: \{[^\n]*paddingBottom: FOOTER_GAP/],
    ['screens/PaywallScreen.js', /  footer: \{[^\n]*paddingBottom: FOOTER_GAP/],
    ['screens/SettingsScreen.js', /  modalFoot: \{[^\n]*paddingBottom: FOOTER_GAP/],
    ['screens/OnboardingFlowScreen.js', /    footer: \{[^\n]*paddingBottom: FOOTER_GAP/],
    ['screens/ProtocolsScreen.js', /  wfoot: \{[^\n]*paddingBottom: FOOTER_GAP/],
  ];
  for (const [f, re] of cases) {
    const src = read(f);
    assert.match(src, re, f);
    assert.match(src, /import \{ FOOTER_GAP \} from '..\/lib\/footerGap'/, f);
  }
});
