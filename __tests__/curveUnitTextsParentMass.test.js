'use strict';
// 2026-12-10 (founder "2A", panel b3216f13; found by the Ads session): since DB-9 the curve shows the body level, and
// for an ester it counts only the hormone ("mg of testosterone": lib/doseInBody bodyUnit, lib/halfLives sOf by
// molecular weight). Two texts still said the curve was the compound as logged, with part of the weight being the
// ester: the FAQ "And my blood test?" (curve_lab) and the combined-line hint (curve_combined_hint).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function load() {
  const src = fs.readFileSync(path.join(__dirname, '../i18n/translations.js'), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'exports', src.replace(/export\s+const/g, 'const') + '\nmodule.exports = { translations };')(mod, mod.exports);
  return mod.exports.translations;
}
const tr = load();
const faq = (lang, id) => tr[lang].faq_categories.flatMap((c) => c.questions || []).find((q) => q.id === id);

const STALE = {
  en: [/part of that weight is the ester/, /as you logged it/, /not active-hormone mass/],
  es: [/parte de ese peso es el éster/, /tal como lo registraste/, /masa de hormona activa/],
  pt: [/parte desse peso é o éster/, /como registrado/, /massa de hormônio ativo/],
  fr: [/une partie de ce poids est l’ester/, /tel que vous l’avez enregistré/, /masse d’hormone active/],
  de: [/ein Teil dieses Gewichts der Ester/, /wie du sie erfasst hast/, /aktiven Hormonmasse/],
  it: [/parte di quel peso è l’estere/, /così come l’hai registrato/, /massa di ormone attivo/],
};
const NOW = {
  en: /without the weight of the ester/, es: /sin el peso del éster/, pt: /sem o peso do éster/,
  fr: /sans le poids de l’ester/, de: /ohne das Gewicht des Esters/, it: /senza il peso dell’estere/,
};

for (const lang of Object.keys(STALE)) {
  test(`${lang}: the curve texts count an ester as its hormone, like the curve`, () => {
    const lab = faq(lang, 'curve_lab');
    assert.ok(lab, 'curve_lab FAQ present');
    const hint = tr[lang].curve_combined_hint;
    for (const re of STALE[lang]) {
      assert.doesNotMatch(lab.a, re);
      assert.doesNotMatch(hint, re);
    }
    assert.match(lab.a, NOW[lang]);
    assert.match(hint, NOW[lang]);
  });
}
