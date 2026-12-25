// Store screenshot captions say nothing about doing math for the user (founder 2026-12-04, items 94/96:
// "Remover dos metadados do app"; panel 234/235: no "calculator", no manual-like wording). Caption 03 uses the
// same words as the site gallery (Ads 98, Painel c353420c): "Your syringe, in units and ml" in six languages.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const CAP = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'store', 'screenshots', 'captions.json'), 'utf8'));
const BANNED = /calculat|calculad|calcul|calcol|cálcul|rechn|\bmath\b|conta da seringa|cuenta de la jeringa|done for you|já feita|ya hecha|déjà fait|schon erledigt|già fatto|how much to draw|quanto puxar|quanto aspirar/i;

const CAP03 = {
  en: 'Your syringe, *in units and ml*',
  pt: 'Sua seringa, *em unidades e ml*',
  es: 'Tu jeringa, *en unidades y ml*',
  fr: 'Votre seringue, *en unités et ml*',
  de: 'Deine Spritze, *in Einheiten und ml*',
  it: 'La tua siringa, *in unità e ml*',
};

function slides(lang) {
  const v = CAP[lang];
  return Array.isArray(v) ? v : (v && (v.slides || v.items)) || [];
}

test('the doses caption headline is the syringe in units and ml, in all six languages', () => {
  for (const [lang, h] of Object.entries(CAP03)) {
    const s = slides(lang).find((x) => x.file === '05_doses');
    assert.ok(s, lang + ' 05_doses missing');
    assert.strictEqual(s.h, h, lang);
  }
});

test('no store headline promises math done for the user', () => {
  for (const lang of Object.keys(CAP03)) {
    for (const s of slides(lang)) assert.doesNotMatch(s.h || '', BANNED, `${lang} ${s.file}: ${s.h}`);
  }
});
