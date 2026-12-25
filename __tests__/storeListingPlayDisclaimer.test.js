'use strict';
// Google Play health policy (answer 12261419): the description must say the app is not a medical device and does not
// diagnose, treat, cure or prevent any medical condition. Added 2026-11-26 (497c07b7) on redesign/graduated, approved
// and published, then lost when the 1.3.3 listing texts were published from a branch that never had it (found 2026-12-24).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const REQUIRED = {
  en: [/not a medical device/i, /diagnose, treat, cure, or prevent any medical condition/i],
  pt: [/Não é um dispositivo médico/i, /não diagnostica, trata, cura nem previne/i],
  es: [/No es un dispositivo médico/i, /no diagnostica, trata, cura ni previene/i],
  fr: [/pas un dispositif médical/i, /ne diagnostique, ne traite, ne guérit ni ne prévient/i],
  de: [/kein Medizinprodukt/i, /Diagnose, Behandlung, Heilung oder Vorbeugung/i],
  it: [/Non è un dispositivo medico/i, /diagnosticare, trattare, curare o prevenire/i],
};
test('store description x6 carries the Google Play medical-device disclaimer and fits 4000 characters', () => {
  for (const [lang, patterns] of Object.entries(REQUIRED)) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'store/listing', lang + '.md'), 'utf8');
    const body = src.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
    for (const p of patterns) assert.match(body, p, lang);
    assert.ok([...body].length <= 4000, lang + ' ' + [...body].length);
  }
});
