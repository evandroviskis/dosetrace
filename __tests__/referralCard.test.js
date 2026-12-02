'use strict';
// The referral card on the entry offer, as the founder approved it on 2026-11-30 ("1 a",
// docs/design/codigo-indicacao-link.html, panel 913d353a):
//  - frame 2: the card opens already expanded (title, field + Aplicar, the hint on where to find the
//    code, on iPhone the system Paste button), so someone in a hurry still sees the field;
//  - frame 4: a code that came from the Play Store link says "Código do link aplicado: <CODE>";
//  - frame 3 (the extra-month sentence) stays OFF: decisions 2026-11-20/24, no such phrase until the
//    store offer-code redemption is proven in both stores. One constant turns it on later;
//  - an error line in the applied state, a spinner on Remover (90-pendencias).
// The locked state (after the first purchase) is not drawn yet: its behaviour is unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../lib/referralCard');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
// Since decision 209 (2026-12-02) the referral card is one shared component (components/ReferralCodeCard)
// that the entry offer renders; the screen's source here is the screen plus that card.
const SRC = read('screens', 'EntryOfferScreen.js') + '\n' + read('components', 'ReferralCodeCard.js');
const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();
const LANGS = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const base = { code: null, source: null, benefitText: null, platform: 'ios', pasteOffered: false, text: '', checking: false };

test('RC-1: the extra-month benefit line is OFF (decisions 2026-11-20/24) — one constant, false', () => {
  assert.equal(C.BENEFIT_LINE_ON, false);
  const m = C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed', benefitText: 'Ganhe 1 mês extra' });
  assert.equal(m.benefit, null, 'a server benefit_text never shows while the constant is off');
});

test('RC-2: when the constant is turned on, only the server benefit_text of an applied code shows', () => {
  const on = (o) => C.referralCardModel({ ...base, ...o, benefitOn: true });
  assert.equal(on({ code: 'ANA-IG', source: 'typed', benefitText: '  1 mês extra  ' }).benefit, '1 mês extra');
  assert.equal(on({ code: 'ANA-IG', source: 'typed', benefitText: '   ' }).benefit, null);
  assert.equal(on({ code: null, benefitText: 'x' }).benefit, null, 'no code, no promise');
});

test('RC-3: no code: the open card with the hint on where to find it, never the closed row', () => {
  const m = C.referralCardModel(base);
  assert.equal(m.applied, false);
  assert.equal(m.hintKey, 'eo_ref_hint');
  assert.equal(m.appliedKey, null);
});

test('RC-4: a code from the Play Store link says so; typed or pasted says "Código X aplicado"', () => {
  assert.equal(C.referralCardModel({ ...base, code: 'ANA-IG', source: 'play_referrer' }).appliedKey, 'eo_ref_link_applied');
  for (const s of ['typed', 'link', null, 'other']) assert.equal(C.referralCardModel({ ...base, code: 'ANA-IG', source: s }).appliedKey, 'eo_ref_applied', String(s));
  const m = C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed' });
  assert.equal(m.applied, true);
  assert.equal(m.hintKey, 'eo_ref_change', 'applied: the line says how to use another code');
});

test('RC-5: the Paste button only on iPhone, only when offered and only with no code yet', () => {
  assert.equal(C.referralCardModel({ ...base, platform: 'ios', pasteOffered: true }).showPaste, true);
  assert.equal(C.referralCardModel({ ...base, platform: 'android', pasteOffered: true }).showPaste, false);
  assert.equal(C.referralCardModel({ ...base, platform: 'ios', pasteOffered: false }).showPaste, false);
  assert.equal(C.referralCardModel({ ...base, platform: 'ios', pasteOffered: true, code: 'ANA-IG', source: 'link' }).showPaste, false);
});

test('RC-6: Aplicar only with a code typed that differs from the applied one, and not while checking', () => {
  assert.equal(C.referralCardModel({ ...base, text: '' }).canApply, false);
  assert.equal(C.referralCardModel({ ...base, text: '  ' }).canApply, false);
  assert.equal(C.referralCardModel({ ...base, text: 'ana-ig' }).canApply, true);
  assert.equal(C.referralCardModel({ ...base, text: 'ana-ig', checking: true }).canApply, false);
  assert.equal(C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed', text: ' ana-ig ' }).canApply, false, 'the same code');
  assert.equal(C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed', text: 'BIA-TT' }).canApply, true, 'another code, before the first purchase (96 A)');
});

test('RC-7: a failed Remover shows a line in the applied state; locked keeps today\'s behaviour (no new text)', () => {
  assert.equal(C.removeErrorKey({ ok: true }), null);
  assert.equal(C.removeErrorKey({ ok: false, reason: 'offline' }), 'eo_ref_remove_failed');
  assert.equal(C.removeErrorKey({ ok: false, reason: 'save' }), 'eo_ref_remove_failed');
  assert.equal(C.removeErrorKey(null), 'eo_ref_remove_failed');
  assert.equal(C.removeErrorKey({ ok: false, reason: 'locked', code: 'ANA-IG' }), null);
});

test('RC-8: the new texts exist in the 6 languages, natural, formal pt, and promise nothing', () => {
  for (const k of ['eo_ref_hint', 'eo_ref_link_applied', 'eo_ref_change', 'eo_ref_remove_failed']) {
    for (const l of LANGS) assert.ok(typeof T[l][k] === 'string' && T[l][k].trim(), `${k} ${l}`);
  }
  // Founder 2026-11-30: "criador" is vague (creator of what?). The hint names the influencer, in every language.
  assert.equal(T.pt.eo_ref_hint, 'Conheceu o DoseTrace por um influenciador? Copie o código que aparece no vídeo ou no perfil e cole aqui.');
  for (const l of ['pt', 'en', 'es', 'fr', 'de', 'it']) {
    assert.match(T[l].eo_ref_hint, /influenc/i, `${l}: names the influencer`);
    assert.doesNotMatch(T[l].eo_ref_hint, /criador|creator|creador|créat|\bcreator\b/i, `${l}: no vague creator`);
  }
  assert.equal(T.pt.eo_ref_link_applied, 'Código do link aplicado: {code}');
  for (const l of LANGS) {
    assert.match(T[l].eo_ref_link_applied, /\{code\}/, l);
    assert.ok(T[l].eo_ref_change.includes(T[l].eo_ref_apply), `${l}: the change line names the real Aplicar button (${T[l].eo_ref_apply})`);
    for (const k of ['eo_ref_hint', 'eo_ref_change', 'eo_ref_remove_failed']) assert.doesNotMatch(T[l][k], /extra|grátis|gratis|gratuit|kostenlos|mês|month|mes |mois|Monat|mese/i, `${k} ${l}: promises nothing`);
  }
  assert.equal(T.en.eo_ref_row, undefined, 'the closed row is gone with its text (rebuild = replace)');
});

test('RC-9: the screen renders the model: always-open card, hint, Paste button, link line, spinner on Remover', () => {
  assert.match(SRC, /from '\.\.\/lib\/referralCard'/);
  assert.match(SRC, /referralCardModel\(\{/);
  assert.doesNotMatch(SRC, /eo_ref_row|refOpen|setRefOpen/, 'no closed row any more');
  assert.match(SRC, /t\(card\.hintKey\)/);
  assert.match(SRC, /t\(card\.appliedKey\)\.replace\('\{code\}', refCode\)/);
  assert.match(SRC, /card\.showPaste \? \([\s\S]{0,300}<ClipboardPasteButton/);
  assert.match(SRC, /<ClipboardPasteButton[\s\S]{0,400}acceptedContentTypes=\{\['plain-text'\]\}/);
  assert.match(SRC, /<ClipboardPasteButton[\s\S]{0,400}onPress=\{pasteCode\}/);
  assert.match(SRC, /applyPastedReferralCode\(/);
  assert.match(SRC, /shouldOfferPaste\(\{ hasCode: !!refCode \}\)/);
  assert.match(SRC, /removing \? <ActivityIndicator/);
  assert.match(SRC, /\{card\.benefit \? /, 'the benefit line only through the model');
  assert.doesNotMatch(SRC, /\{refBenefit \?/, 'never the raw server text');
  assert.doesNotMatch(SRC, /autoFocus/, 'the always-open field never pops the keyboard on arrival');
});

test('RC-10: the app never reads the clipboard by itself (only the system Paste button hands it over)', () => {
  for (const f of [SRC, read('lib', 'referralCard.js'), read('lib', 'referralSync.js')]) {
    assert.doesNotMatch(f, /getStringAsync|getUrlAsync|getImageAsync/);
  }
});

test('RC-11: theme tokens only in the card (no literal colors)', () => {
  const CARD = read('components', 'ReferralCodeCard.js');
  const card = CARD.slice(CARD.indexOf('{/* The referral code'), CARD.indexOf('const makeStyles'));
  assert.ok(card.length > 200, 'card block found');
  assert.doesNotMatch(card, /#[0-9a-fA-F]{3,8}\b|'white'|'black'|rgba?\(/);
});

test('RC-12: Paste with a plain code copied from a video or profile fills the field (she taps Aplicar); other text nothing', () => {
  assert.equal(C.pastedFieldText({ type: 'text', text: ' ana-ig ' }), 'ANA-IG');
  assert.equal(C.pastedFieldText('BIA-TT'), 'BIA-TT');
  assert.equal(C.pastedFieldText({ type: 'text', text: 'olha esse app incrível' }), null);
  assert.equal(C.pastedFieldText({ type: 'image', data: 'x' }), null);
  assert.equal(C.pastedFieldText(null), null);
  assert.match(SRC, /reason === 'not_code'[\s\S]{0,200}pastedFieldText\(data\)[\s\S]{0,120}setRefText\(plain\)/, 'the screen fills the field, no server call');
});
