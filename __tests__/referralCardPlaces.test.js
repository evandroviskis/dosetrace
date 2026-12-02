'use strict';
// The referral card in two more places (docs/design/codigo-indicacao-paywall-ajustes.html, founder
// decisions 209 and 210, 2026-12-02): AP1a the paywall link "Tenho um código de indicação" under the
// plan cards that opens the SAME card in place; AP1b the Ajustes row "Código de indicação" (subtitle:
// the applied code or "Nenhum") that opens a screen with the same card, whose only title is the
// screen's (no heading inside the card, decision 210); AP3 the card is read-only after the first
// purchase, also for someone who bought WITHOUT a code (rule 96 A: no code can be added any more).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../lib/referralCard');
const { purchasedFrom } = require('../lib/purchaseHistory');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();
const LANGS = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const base = { code: null, source: null, benefitText: null, platform: 'ios', pasteOffered: true, text: '', checking: false };

test('RP-1: bought without a code: the card is locked with "Nenhum" and its own line; nothing can be added', () => {
  const m = C.referralCardModel({ ...base, purchased: true });
  assert.equal(m.applied, false);
  assert.equal(m.locked, true);
  assert.equal(m.appliedKey, null);
  assert.equal(m.noneKey, 'ref_none');
  assert.equal(m.lockedKey, 'eo_ref_locked_none_note');
  assert.equal(m.showField, false);
  assert.equal(m.showRemove, false);
  assert.equal(m.showPaste, false, 'no Paste on a locked card');
  assert.equal(m.canApply, false);
  assert.equal(m.hintKey, null);
});

test('RP-2: bought with a code (even before the server said locked): the locked card with the code', () => {
  for (const locked of [null, undefined, false, true]) {
    const m = C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed', text: 'ANA-IG', locked, purchased: true });
    assert.equal(m.locked, true);
    assert.equal(m.appliedKey, 'eo_ref_applied');
    assert.equal(m.noneKey, null);
    assert.equal(m.lockedKey, 'eo_ref_locked_note');
    assert.equal(m.showRemove, false);
    assert.equal(m.showField, false);
  }
});

test('RP-3: no purchase known (false, unknown): the card exactly as before', () => {
  for (const purchased of [false, null, undefined]) {
    const empty = C.referralCardModel({ ...base, purchased });
    assert.equal(empty.locked, false);
    assert.equal(empty.noneKey, null);
    assert.equal(empty.showField, true);
    assert.equal(empty.showPaste, true);
    assert.equal(empty.hintKey, 'eo_ref_hint');
    const withCode = C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed', purchased });
    assert.equal(withCode.locked, false);
    assert.equal(withCode.showRemove, true);
  }
});

test('RP-4: where the card shows: the paywall link only while a code can still be added', () => {
  const open = C.referralCardModel({ ...base });
  const applied = C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed' });
  const locked = C.referralCardModel({ ...base, purchased: true });
  // Entry offer and the Ajustes screen: always the card.
  assert.equal(C.referralEntryView({ card: open, collapsible: false, opened: false, ready: false }), 'card');
  assert.equal(C.referralEntryView({ card: locked, collapsible: false, opened: false, ready: true }), 'card');
  // Paywall: nothing until the stored code and the purchase answer are read (no link that vanishes).
  assert.equal(C.referralEntryView({ card: open, collapsible: true, opened: false, ready: false }), 'none');
  assert.equal(C.referralEntryView({ card: open, collapsible: true, opened: false, ready: true }), 'link');
  assert.equal(C.referralEntryView({ card: open, collapsible: true, opened: true, ready: true }), 'card');
  // "Se a conta já tem um código, o paywall mostra direto o cartão ... sem o link."
  assert.equal(C.referralEntryView({ card: applied, collapsible: true, opened: false, ready: true }), 'card');
  // After the first purchase nothing can be added: no link on the paywall.
  assert.equal(C.referralEntryView({ card: locked, collapsible: true, opened: false, ready: true }), 'none');
  assert.equal(C.referralEntryView({ card: locked, collapsible: true, opened: true, ready: true }), 'none');
});

test('RP-5: the Ajustes row subtitle is the applied code or "Nenhum"', () => {
  const t = (k) => T.pt[k];
  assert.deepEqual(C.referralRowSubtitle({ code: 'ANA-IG', source: 'typed' }, t), { text: 'ANA-IG', isCode: true });
  assert.deepEqual(C.referralRowSubtitle(null, t), { text: 'Nenhum', isCode: false });
  assert.deepEqual(C.referralRowSubtitle({ code: '' }, t), { text: 'Nenhum', isCode: false });
  assert.deepEqual(C.referralRowSubtitle({ code: 'x' }, t), { text: 'Nenhum', isCode: false }, 'not a code shape');
});

test('RP-6: "bought" comes from the store history (RevenueCat customer info); a promotional grant is not a purchase', () => {
  assert.equal(purchasedFrom(null), null, 'unknown');
  assert.equal(purchasedFrom({ allPurchasedProductIdentifiers: [], entitlements: { all: {} } }), false);
  assert.equal(purchasedFrom({ allPurchasedProductIdentifiers: ['yearly'] }), true);
  assert.equal(purchasedFrom({ allPurchasedProductIdentifiers: ['quarterly:p3m'] }), true);
  assert.equal(purchasedFrom({ allPurchasedProductIdentifiers: ['rc_promo_DoseTrace Pro_monthly'], entitlements: { all: { 'DoseTrace Pro': { store: 'PROMOTIONAL', productIdentifier: 'rc_promo_DoseTrace Pro_monthly' } } } }), false, 'a RevenueCat promo grant');
  assert.equal(purchasedFrom({ allPurchasedProductIdentifiers: [], entitlements: { all: { 'DoseTrace Pro': { store: 'PLAY_STORE', productIdentifier: 'yearly:yearly-base' } } } }), true, 'expired subscription still counts');
  assert.equal(purchasedFrom({ allPurchasedProductIdentifiers: [], nonSubscriptionTransactions: [{ productIdentifier: 'lifetime' }] }), true, 'lifetime');
});

test('RP-7: the new strings in all 6 languages, one term per concept, natural, right register', () => {
  assert.equal(T.pt.ref_paywall_link, 'Tenho um código de indicação');
  assert.equal(T.pt.ref_none, 'Nenhum');
  for (const l of LANGS) {
    for (const k of ['ref_paywall_link', 'ref_none', 'eo_ref_locked_none_note', 'settings_referral_code']) {
      const v = T[l][k];
      assert.ok(typeof v === 'string' && v.trim().length > 0, `${l}.${k}`);
      assert.doesNotMatch(v, /\p{Extended_Pictographic}/u, `${l}.${k}: no emoji`);
    }
    assert.equal(T[l].settings_referral_code, T[l].eo_ref_label, `${l}: the row and the screen use the card's own term`);
    // The link names the code with the same term as the card (case-insensitive).
    assert.ok(T[l].ref_paywall_link.toLowerCase().includes(T[l].eo_ref_label.toLowerCase()), `${l}: same term in the link`);
    assert.ok(T[l].eo_ref_locked_none_note.toLowerCase().includes(T[l].eo_ref_label.toLowerCase()), `${l}: same term in the locked line`);
  }
  assert.match(T.fr.eo_ref_locked_none_note, /\bvotre\b/, 'fr: vous');
  assert.match(T.de.eo_ref_locked_none_note, /\bdein/, 'de: du');
  assert.match(T.es.eo_ref_locked_none_note, /\btu\b/, 'es: tú');
  assert.match(T.it.eo_ref_locked_none_note, /\btuo\b/, 'it: tu');
  assert.doesNotMatch(T.pt.eo_ref_locked_none_note, /\b(a gente|dá para|não deu)\b/i, 'pt: formal');
});

test('RP-8: one card, three places: the entry offer, the paywall and the Ajustes screen render the shared component', () => {
  const card = read('components', 'ReferralCodeCard.js');
  assert.match(card, /referralCardModel\(\{[^}]*purchased/, 'the model gets the purchase answer');
  assert.match(card, /hasEverPurchased\(\)/, 'from lib/entitlement (the one place that reads the store)');
  assert.match(card, /showTitle \? \(/, 'the heading can be left out (decision 210)');
  assert.match(card, /card\.noneKey \?/);
  assert.match(card, /t\('ref_paywall_link'\)/);
  const eo = read('screens', 'EntryOfferScreen.js');
  assert.match(eo, /<ReferralCodeCard\b/);
  assert.doesNotMatch(eo, /referralCardModel\(/, 'no second card in the entry offer');
  const pw = read('screens', 'PaywallScreen.js');
  assert.match(pw, /<ReferralCodeCard[^>]*collapsible/);
  const at = pw.indexOf('<ReferralCodeCard');
  assert.ok(at > pw.indexOf('s.plans') && at < pw.indexOf('<View style={s.lifetime}>'), 'under the plan cards, above the buy buttons');
  const buy = pw.slice(pw.indexOf('async function doPurchase'), pw.indexOf('async function handleRestore'));
  assert.ok(buy.indexOf('syncReferralAttributes(') > 0 && buy.indexOf('syncReferralAttributes(') < buy.indexOf('purchasePackage('), 'the code reaches RevenueCat before the purchase (creators AP4)');
  const scr = read('screens', 'ReferralCodeScreen.js');
  assert.match(scr, /<ReferralCodeCard[^>]*showTitle=\{false\}/, 'decision 210: no heading in the card');
  assert.match(scr, /t\('settings_referral_code'\)/, 'the title once, as the screen title');
  const st = read('screens', 'SettingsScreen.js');
  assert.match(st, /navigation\.navigate\('ReferralCode'\)/);
  assert.match(st, /referralRowSubtitle\(/);
  for (const fn of ['renderPhone', 'renderBook']) {
    const body = st.slice(st.indexOf(`function ${fn}()`));
    assert.match(body.slice(0, 1500), /\{renderPremiumCard\(\)\}\s*\{renderReferralRow\(\)\}/, `${fn}: right under the Premium / subscription card`);
  }
  assert.match(read('App.js'), /<Stack\.Screen name="ReferralCode" component=\{ReferralCodeScreen\}/);
  assert.match(read('lib', 'entitlement.js'), /hasEverPurchased/);
});

test('RP-9: theme tokens only in the new and changed card code (no literal colors)', () => {
  for (const f of [['components', 'ReferralCodeCard.js'], ['screens', 'ReferralCodeScreen.js']]) {
    const src = read(...f).split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b|'white'|'black'|rgba?\(/, f.join('/'));
  }
  const st = read('screens', 'SettingsScreen.js');
  const row = st.slice(st.indexOf('function renderReferralRow'), st.indexOf('function renderVersionFooter'));
  assert.ok(row.length > 100);
  assert.doesNotMatch(row, /#[0-9a-fA-F]{3,8}\b|'white'|'black'|rgba?\(/);
});
