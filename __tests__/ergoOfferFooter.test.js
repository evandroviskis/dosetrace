'use strict';
// One-hand layout, block 2 (founder 2026-12-12): the entry offer and the paywall keep the buy button, the
// short price / renewal line (Apple 3.1.2) and (offer only) "Continuar no plano grátis" in a fixed footer;
// Terms and Privacy stay in the scroll.
const test = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./helpers/extractFn');

const OFFER = read('screens/EntryOfferScreen.js');
const PAY = read('screens/PaywallScreen.js');
const parts = (src) => {
  const open = src.indexOf('<ScrollView {...kb.scrollProps}');
  const close = src.indexOf('</ScrollView>', open);
  return { scroll: src.slice(open, close), footer: src.slice(close, close + 4000) };
};

test('ERG-6: offer footer holds renewal line, buy button and the free-plan button; the scroll does not', () => {
  const { scroll, footer } = parts(OFFER);
  const f = footer.slice(0, footer.indexOf('<FreePremiumSheet'));
  assert.match(f, /testID="offer-footer"/);
  for (const frag of ['model.renewal', 'onPress={doPurchase}', "finish('free')", "t('eo_continue_free')"]) {
    assert.ok(f.includes(frag), `footer has ${frag}`);
    assert.ok(!scroll.includes(frag), `scroll lacks ${frag}`);
  }
});

test('ERG-7: offer Terms and Privacy (Apple 3.1.2) stay at the end of the scroll', () => {
  const { scroll } = parts(OFFER);
  assert.match(scroll, /t\('eo_terms'\)/);
  assert.match(scroll, /t\('eo_privacy'\)/);
  assert.ok(scroll.indexOf("t('eo_terms')") > scroll.indexOf('ReferralCodeCard'));
});

test('ERG-8: paywall footer holds the buy button and its price / renewal disclosure; plans and legal links stay in the scroll', () => {
  const { scroll, footer } = parts(PAY);
  const f = footer.slice(0, footer.indexOf('<FeaturePreviewSheet'));
  assert.match(f, /testID="paywall-footer"/);
  for (const frag of ['doPurchase(cta.pkg, selected)', 'cta.title', 'cta.sub', 'cta.legalKey']) {
    assert.ok(f.includes(frag), `footer has ${frag}`);
    assert.ok(!scroll.includes(frag), `scroll lacks ${frag}`);
  }
  assert.match(scroll, /renderPlan\('annual'/);
  assert.match(scroll, /t\(terms\.labelKey\)/);
  assert.match(scroll, /settings_privacy_policy/);
});

test('ERG-9: footers are theme-token only and step aside while the keyboard is up', () => {
  for (const src of [OFFER, PAY]) {
    const m = src.match(/  footer: \{[^\n]*\}/)[0];
    assert.ok(!/#[0-9a-fA-F]{3,6}|'white'|'black'|rgba?\(/.test(m));
    assert.match(m, /c\.ground/);
    assert.match(src, /kb\.kbHeight (> 0 \? null|=== 0)/);
  }
});
