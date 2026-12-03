'use strict';
// Frame 5 of docs/design/codigo-indicacao-link.html, approved by the founder 2026-11-30 ("1 A"): after
// the account's first purchase the referral code is fixed (rule 96 A, AP3). The card shows the code as
// applied with the check, NO field, NO Aplicar, NO Remover and NO Paste button, and one line says why:
// "Este código ficou ligado à sua conta na primeira compra e não pode mais ser trocado nem removido."
// The card turns locked when the stored record says locked (lib/referralCode), and also when Aplicar or
// Remover come back with reason 'locked' (the stored record is read again; no generic error line).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../lib/referralCard');

// Since decision 209 (2026-12-02) the referral card is one shared component (components/ReferralCodeCard)
// that the entry offer renders; the screen's source here is the screen plus that card.
const SRC = ['screens/EntryOfferScreen.js', 'components/ReferralCodeCard.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();
const LANGS = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const base = { code: null, source: null, benefitText: null, platform: 'ios', pasteOffered: true, text: '', checking: false };

test('RCL-1: a locked applied code: no field, no Aplicar, no Remover, no Paste, the locked line', () => {
  const m = C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed', text: 'ANA-IG', locked: true });
  assert.equal(m.applied, true);
  assert.equal(m.locked, true);
  assert.equal(m.appliedKey, 'eo_ref_applied');
  assert.equal(m.showField, false);
  assert.equal(m.showRemove, false);
  assert.equal(m.showPaste, false);
  assert.equal(m.canApply, false);
  assert.equal(m.hintKey, null, 'the "use another code" hint would contradict the locked line');
  assert.equal(m.lockedKey, 'eo_ref_locked_note');
});

test('RCL-2: a code from the Play Store link that is locked keeps its own applied line', () => {
  const m = C.referralCardModel({ ...base, platform: 'android', code: 'ANA-IG', source: 'play_referrer', locked: true });
  assert.equal(m.appliedKey, 'eo_ref_link_applied');
  assert.equal(m.locked, true);
  assert.equal(m.showField, false);
});

test('RCL-3: not locked (false, unknown, or no code): the card as before, with field and Remover', () => {
  for (const locked of [false, null, undefined]) {
    const m = C.referralCardModel({ ...base, code: 'ANA-IG', source: 'typed', locked });
    assert.equal(m.locked, false);
    assert.equal(m.showField, true);
    assert.equal(m.showRemove, true);
    assert.equal(m.lockedKey, null);
    assert.equal(m.hintKey, 'eo_ref_change');
  }
  const empty = C.referralCardModel({ ...base, locked: true });
  assert.equal(empty.locked, false, 'no code: nothing to lock, the open card stays');
  assert.equal(empty.showField, true);
  assert.equal(empty.showRemove, false);
  assert.equal(empty.showPaste, true);
});

test('RCL-4: the locked line in all 6 languages, natural and in the right register', () => {
  assert.equal(T.pt.eo_ref_locked_note, 'Este código ficou ligado à sua conta na primeira compra e não pode mais ser trocado nem removido.');
  assert.equal(T.en.eo_ref_locked_note, 'This code was linked to your account with your first purchase and can no longer be changed or removed.');
  for (const l of LANGS) {
    const v = T[l].eo_ref_locked_note;
    assert.ok(typeof v === 'string' && v.length > 20, `${l} has the line`);
    assert.doesNotMatch(v, /\p{Extended_Pictographic}/u, `${l}: no emoji`);
  }
  assert.match(T.fr.eo_ref_locked_note, /\bvotre\b/, 'fr: vous');
  assert.match(T.de.eo_ref_locked_note, /\bdein/, 'de: du');
  assert.match(T.es.eo_ref_locked_note, /\btu\b/, 'es: tú');
  assert.match(T.it.eo_ref_locked_note, /\btuo\b/, 'it: tu');
});

test('RCL-5: the screen keeps the record\'s locked flag and draws the locked card from the model', () => {
  assert.match(SRC, /setRefLocked\(rec\.locked === true\)/, 'refreshCode reads the stored locked flag');
  assert.match(SRC, /locked: refLocked/, 'the model gets it');
  assert.match(SRC, /card\.showRemove \?/, 'Remover only when the model allows');
  assert.match(SRC, /card\.showField \?/, 'field + Aplicar only when the model allows');
  assert.match(SRC, /card\.lockedKey \? <(?:Text|WholeWordText) style=\{s\.couponLocked\}>\{t\(card\.lockedKey\)\}<\/(?:Text|WholeWordText)> : null/);
  assert.match(SRC, /card\.hintKey \? <(?:Text|WholeWordText) style=\{s\.couponHint\}>\{t\(card\.hintKey\)\}<\/(?:Text|WholeWordText)> : null/);
});

test('RCL-6: Aplicar or Remover answering locked switch to the locked card, never the generic error', () => {
  assert.doesNotMatch(SRC, /locked: 'eo_ref_save_failed'/, 'locked is no longer mapped to "could not save"');
  const apply = SRC.slice(SRC.indexOf('async function applyCode'), SRC.indexOf('async function removeCode'));
  assert.match(apply, /r\.reason === 'locked'\) \{ refreshCode\(\); return(?: r)?; \}/);
  assert.equal(C.removeErrorKey({ ok: false, reason: 'locked', code: 'ANA-IG' }), null);
  const remove = SRC.slice(SRC.indexOf('async function removeCode'), SRC.indexOf('async function pasteCode'));
  assert.match(remove, /refreshCode\(\)/, 'Remover locked reads the record again (now locked: true)');
});

test('RCL-7: the locked line uses theme tokens only', () => {
  const style = /couponLocked:\s*\{([^}]*)\}/.exec(SRC);
  assert.ok(style, 'couponLocked style exists');
  assert.doesNotMatch(style[1], /#[0-9a-fA-F]{3,8}|'white'|'black'|rgba?\(/);
  assert.match(style[1], /color: c\.\w+/);
});
