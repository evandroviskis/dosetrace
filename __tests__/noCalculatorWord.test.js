'use strict';
// Founder decision 2026-12-04 (Apple guideline 1.4.2, drug-dosage calculators): the word
// "calculator" appears nowhere in the app's user-facing text, in any of the six languages, even
// where the math is generic ("Calculadora de porções" became "Suas porções"). The math does not
// change, only names and sentences. Internal ids (the FAQ id 'recon_calculator') are not text.
// The legal privacy policy (settings_privacy_body) is a separate document and is left as written.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

function translations() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'i18n/translations.js'), 'utf8')
    .replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };';
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  return mod.exports.translations;
}

const WORD = /\b(calculators?|calculadoras?|calculatrices?|calculateurs?|\w*rechner\w*|calcolator[ei]|calcolatric[ei])\b/i;
const SKIP_KEYS = new Set(['settings_privacy_body', 'id']);

function walk(v, where, out) {
  if (typeof v === 'string') { if (WORD.test(v)) out.push(`${where}: ${v.match(WORD)[0]}`); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${where}[${i}]`, out)); return; }
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) if (!SKIP_KEYS.has(k)) walk(x, `${where}.${k}`, out);
  }
}

test('no user-facing text says "calculator" in any language (1.4.2, founder 2026-12-04)', () => {
  const T = translations();
  const hits = [];
  for (const lang of ['en', 'es', 'pt', 'fr', 'de', 'it']) walk(T[lang], lang, hits);
  assert.deepEqual(hits, []);
});

test('the anchor names the founder gave (pt) are in place', () => {
  const pt = translations().pt;
  assert.equal(pt.protocols_serving_title, 'Suas porções');
  assert.equal(pt.protocols_syringe_title, 'Sua seringa');
  assert.equal(pt.pw_free_calc, 'Energia e proteína');
  assert.equal(pt.body_section_calc, 'Energia e proteína');
  assert.equal(pt.body_card_calc_title, 'Taxa basal, energia e proteína');
  assert.equal(pt.cal_sb_open_bmr, 'Taxa metabólica basal');
  assert.equal(pt.onboarding_ready_feat_1, 'Frasco e seringa');
});

test('store listings carry no "calculator" either', () => {
  const dir = path.join(__dirname, '..', 'store', 'listing');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), WORD, f);
  }
});
