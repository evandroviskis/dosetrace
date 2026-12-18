'use strict';
// The app renamed its curve feature "Dose in the body" to "Estimated amount in the body" (app cbb3157a/1babd2dc).
// The public home page says the new name in the six languages and no longer the old one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.join(__dirname, '..', 'web');
const read = (p) => fs.readFileSync(path.join(WEB, p), 'utf8');
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'];
const NEW_NAME = {
  en: 'Estimated amount in the body',
  es: 'Cantidad estimada en el cuerpo',
  pt: 'Quantidade estimada no corpo',
  fr: 'Quantité estimée dans le corps',
  de: 'Geschätzte Menge im Körper',
  it: 'Quantità stimata nel corpo'
};
const OLD_NAMES = ['Dose in the body', 'Dosis en el cuerpo', 'Dose no corpo', 'Dose dans le corps', 'Dosis im Körper', 'Dose nel corpo'];

function dict() {
  const ctx = { window: {}, document: { readyState: 'loading', addEventListener() {} } };
  vm.runInNewContext(read('i18n.js'), ctx);
  return ctx.window.DT_I18N;
}

test('curve name: i18n.js and index.html carry none of the six old names', () => {
  for (const f of ['i18n.js', 'index.html']) {
    const t = read(f).toLowerCase();
    for (const old of OLD_NAMES) assert.ok(!t.includes(old.toLowerCase()), f + ' still says ' + old);
  }
});

test('curve name: f5_t and cap0 are the new name + (Premium) in each language; prem_8, f8_d and q4_a name it', () => {
  const D = dict();
  for (const l of LANGS) {
    assert.equal(D[l].f5_t, NEW_NAME[l] + ' (Premium)', l + ' f5_t');
    assert.equal(D[l].cap0, NEW_NAME[l] + ' (Premium)', l + ' cap0');
    assert.equal(D[l].prem_8, NEW_NAME[l], l + ' prem_8');
    for (const k of ['f8_d', 'q4_a']) assert.ok(D[l][k].includes(NEW_NAME[l]), l + ' ' + k);
  }
});

test('curve name: the English defaults, the image alt and the structured data in index.html use the new name', () => {
  const html = read('index.html');
  assert.ok(html.includes('"Estimated amount in the body (Premium)",'));
  assert.ok(html.includes('alt="Estimated amount in the body, built from logged doses and published half-lives"'));
  assert.ok(html.includes('data-i18n="f5_t">Estimated amount in the body (Premium)<'));
});
