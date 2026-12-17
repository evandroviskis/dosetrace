// Founder items 94/96 (2026-12-04) + panel 278f5d37 A (2026-12-05): no store field may name a
// calculator, promise math done for the user, or read like a manual ("how much to draw"). Texts from
// conversas/pecas-2026-12-04/metadados-sem-calculator.md (Ads, vetted by promo-app-expert).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it'];
const BANNED = /calculat|calculad|calcul|calcol|cálcul|rechn|\bmath\b|conta da seringa|conta do frasco|cuenta de la jeringa|how much to draw|quanto aspirar|quanto puxar|cuánto cargar|combien prélever|wie viel aufziehen|quanto aspirare|\bArzt|Ärztin|your doctor|seu médico/i;

function read(lang) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'store', 'listing', `${lang}.md`), 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src);
  const fm = {};
  for (const line of m[1].split('\n')) { const kv = /^(\w+):\s*"(.*)"\s*$/.exec(line); if (kv) fm[kv[1]] = kv[2]; }
  return { fm, body: m[2] };
}

test('store listings: no calculator word, no manual tone, in any visible field', () => {
  for (const lang of LANGS) {
    const { fm, body } = read(lang);
    for (const k of ['apple_subtitle', 'apple_promo', 'play_short', 'play_title', 'apple_name']) {
      assert.ok(!BANNED.test(fm[k] || ''), `${lang} ${k}: ${fm[k]}`);
    }
    body.split('\n').forEach((line, i) => assert.ok(!BANNED.test(line), `${lang} body line ${i + 1}: ${line}`));
  }
});

test('Apple keywords: the 1.3.3 set (founder 1deb9d2a = A: diary, insulin, pen, widget), no calculator/converter/mix/dosage, <= 100 chars', () => {
  const KW = {
    en: 'diary,peptide,TRT,GLP-1,vial,pen,syringe,units,reconstitution,widget,bloodwork,lab,vaccine,shot,mg',
    pt: 'diário,insulina,peptídeo,TRT,GLP-1,frasco,caneta,seringa,unidades,reconstituição,widget,exame,vacina',
    es: 'diario,insulina,péptido,TRT,GLP-1,vial,pluma,jeringa,unidades,reconstitución,widget,análisis,vacuna',
    fr: 'insuline,peptide,TRT,GLP-1,flacon,stylo,seringue,unités,UI,reconstitution,widget,analyse,vaccin',
    de: 'Insulin,Peptid,TRT,GLP-1,Fläschchen,Vial,Pen,Spritze,Einheiten,IE,Rekonstitution,Widget,Laborwerte',
    it: 'diario,insulina,peptide,TRT,GLP-1,flacone,penna,siringa,unità,UI,ricostituzione,widget,analisi',
  };
  for (const lang of LANGS) {
    const kw = read(lang).fm.apple_keywords;
    assert.strictEqual(kw, KW[lang], lang);
    assert.ok([...kw].length <= 100, `${lang} ${[...kw].length}`);
    assert.ok(!/calcul|rechn|calcol|convert|conversion|\bmix|dosage/i.test(kw), lang);
  }
});

test('length limits: Apple promo <= 170, Play short <= 80', () => {
  for (const lang of LANGS) {
    const { fm } = read(lang);
    assert.ok([...fm.apple_promo].length <= 170, `${lang} promo ${[...fm.apple_promo].length}`);
    assert.ok([...fm.play_short].length <= 80, `${lang} short ${[...fm.play_short].length}`);
  }
});
