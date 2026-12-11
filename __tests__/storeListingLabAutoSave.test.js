'use strict';
// 2026-12-10 (founder "1A", panel f0a050ae): the lab scan saves what it reads straight away (decided 2026-07-23,
// docs/decisions.md:267; screens/BodyScreen.js persistMarkers) and every value can be corrected afterwards. The store
// text said "you check them before saving" in all 6 languages — a promise the app does not keep.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BEFORE_SAVE = {
  en: /before saving/i, es: /antes de guardar/i, pt: /antes de salvar/i,
  fr: /avant d.enregistrer/i, de: /vor dem Speichern/i, it: /prima di salvare/i,
};
const AFTER = {
  en: /correct any of them afterwards/, es: /después puedes revisar y corregir/, pt: /depois, você pode conferir e corrigir/,
  fr: /ensuite vérifier et corriger/, de: /danach kannst du jeden Wert prüfen und korrigieren/, it: /poi puoi controllare e correggere/,
};

for (const lang of Object.keys(BEFORE_SAVE)) {
  test(`store listing (${lang}): the lab journal says values are saved and can be corrected afterwards`, () => {
    const md = fs.readFileSync(path.join(__dirname, '..', 'store', 'listing', `${lang}.md`), 'utf8');
    const lab = md.split('\n').find((l) => /PDF/.test(l) && /(Premium)/.test(l) && /lab|análisis|exames|analyses|Befund|esami/i.test(l));
    assert.ok(lab, 'lab journal line present');
    assert.doesNotMatch(lab, BEFORE_SAVE[lang]);
    assert.match(lab, AFTER[lang]);
  });
}
