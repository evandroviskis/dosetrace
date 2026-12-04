'use strict';
// Founder 2026-12-04 (with the "no calculator" sweep, Apple 1.4.2): no in-app text reads like a manual. The person
// enters their dose and what is in the vial, and the app shows the units on the syringe; it never teaches how to
// mix, reconstitute or inject, nor says how much to draw or what to take.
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

const MANUAL = /how much to draw|exactly how much|handle the mixing|draw \{n\} units|quanto puxar|exatamente quanto|cuidamos das contas|puxe \{n\}|cuánto cargar|exactamente cuánto|combien prélever|quantité à prélever|wie viel du aufziehst|aufziehen musst|wie viel in die spritze|quanto prelevare|esattamente quanto|preleva \{n\}|draw to|puxar até|puxe até|carga hasta|cargar hasta|prélever jusqu|prélevez|aufziehen bis|preleva fino a|volume a aspirar|volumen a cargar|quantità da prelevare|aufziehmenge/i;

function walk(v, where, out) {
  if (typeof v === 'string') { if (MANUAL.test(v)) out.push(`${where}: ${v}`); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${where}[${i}]`, out)); return; }
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'id') walk(x, `${where}.${k}`, out);
}

test('no in-app text says how much to draw or that the app handles the mixing, in any language', () => {
  const T = translations();
  const hits = [];
  for (const lang of ['en', 'es', 'pt', 'fr', 'de', 'it']) walk(T[lang], lang, hits);
  assert.deepEqual(hits, []);
});

test('the founder anchors (pt) are in place', () => {
  const T = translations();
  const pt = T.pt;
  assert.equal(pt.ob_help_syringe, 'Ver as unidades na seringa para a sua dose');
  assert.equal(pt.ob_ready_prep_body, 'Assim que você criar sua conta, mostramos as unidades na seringa para a dose que você informou.');
  assert.equal(pt.obi_syr_title, 'As unidades na seringa, sem fazer conta');
  assert.equal(pt.ob_feat1_d, 'Informe o frasco e a sua dose: o app faz a conta das unidades na seringa.');
  const faq = (id) => pt.faq_categories.flatMap((c) => c.questions).find((q) => q.id === id).a;
  for (const id of ['start_what', 'recon_calculator']) assert.match(faq(id), /mostra as unidades na seringa para a dose que você informa/, id);
});

test('one neutral term for the syringe result: the Today card, the enlarged syringe, the protocol page and the assistant', () => {
  const T = translations();
  const want = { en: 'On the syringe', pt: 'Na seringa', es: 'En la jeringa', fr: 'Sur la seringue', de: 'Auf der Spritze', it: 'Sulla siringa' };
  for (const [l, w] of Object.entries(want)) {
    for (const k of ['protocols_syringe_draw_to', 'protocols_draw_label', 'protocols_draw', 'ap_row_draw']) assert.equal(T[l][k], w, `${l} ${k}`);
    for (const k of ['ap_fact_draw', 'ap_fact_draw_ml']) assert.ok(T[l][k].toLowerCase().includes(w.toLowerCase()), `${l} ${k}: ${T[l][k]}`);
  }
});
