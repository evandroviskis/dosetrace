'use strict';
// Writer's review of every app text, 2026-11-30 (docs/review/revisao-textos-2026-11-30.md): the items that
// break a standing rule, fixed on the spot. The app never advises, interprets or promises an outcome
// (CLAUDE.md AI/regulatory hard line, Apple 1.4.1); no text assumes water as the diluent (founder
// 2026-11-20); the person sends the lab report as a PDF or photo, never "take a photo" (founder 2026-11-20);
// the curve is "Dose no corpo", never a serum level (founder 2026-11-13); no bare technical notation.
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../i18n/translations.js');
const T = m.translations || m.default || m;
const LANGS = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const faqA = (l, id) => T[l].faq_categories.flatMap((c) => c.questions).find((q) => q.id === id).a;

test('streak explainer counts entries; it never says keeping doses on time is how you reach the goal', () => {
  assert.equal(T.pt.today_streak_explainer, 'Mostra a sua sequência: as doses programadas que você registrou seguidas, sem pular nenhuma. É uma contagem dos seus registros, não uma avaliação.');
  const PROMISE = /caminho para chegar|how you get there|manera de alcanzarlo|permettra de l'atteindre|erreichst es|Lo raggiungi|objetivo|goal|objectif|Ziel|obiettivo/i;
  for (const l of LANGS) assert.doesNotMatch(T[l].today_streak_explainer, PROMISE, l);
});

test('the vial note claims no stability and assumes no water; it points to the label and the expiry the person sets', () => {
  assert.equal(T.pt.protocols_bac_info, 'Quanto tempo o frasco dura depende do composto e do diluente: siga o rótulo ou o seu profissional de saúde. O app usa a validade que você definir.');
  for (const l of LANGS) assert.doesNotMatch(T[l].protocols_bac_info, /30|bacterio|bactério|bakterio|batterio|stable|estable|stabil|estáve/i, l);
});

test('the calculator texts give no diet advice and do not interpret the result', () => {
  assert.equal(T.pt.cal_estimate_note, 'São estimativas por fórmula, um ponto de partida. Seus números reais, medidos com as suas pesagens e o seu registro de comida, mostram quanto você gasta de verdade.');
  for (const l of LANGS) {
    assert.doesNotMatch(T[l].cal_estimate_note, /ajuste|adjust|ajústalo|ajustez|passe sie|regolalo|3[-–]4/i, `${l} estimate`);
    assert.doesNotMatch(T[l].cal_expl_deficit_body, /reduza a meta|lower the target|baja el objetivo|baissez l'objectif|senke das Ziel|abbassa l'obiettivo/i, `${l} deficit`);
    assert.doesNotMatch(T[l].cal_expl_measure_body, /recomposi|rekomposi|ricomposi|progresso real|real progress|progreso real|vrai progrès|echter Fortschritt|progresso reale/i, `${l} measure`);
  }
  assert.match(T.pt.cal_expl_deficit_body, /Por isso, uma conta feita com o seu peso de meses atrás pode não valer para o seu peso de hoje\.$/);
});

test('Dose no corpo texts: no serum level, no F = 1 / IM notation', () => {
  for (const l of LANGS) {
    for (const k of ['serum_preview_title', 'serum_preview_body']) assert.doesNotMatch(T[l][k], /sérico|serum|sérica|sérique|Serum|siero|accumul|acumul|akkumul|accumul/i, `${l}.${k}`);
    assert.doesNotMatch(T[l].body_depot_note, /F\s*=\s*1|\bIM\b/, l);
  }
  assert.equal(T.pt.serum_preview_title, 'Veja quanto ainda resta no corpo');
});

test('labs are sent as a PDF or photo; no "take a photo", no US labs outside English', () => {
  const PHOTO = /foto|photo|Foto/;
  const TAKE = /Tire uma foto|Take a photo|Haz una foto|Prenez une photo|Fotografiere|Scatta una foto/i;
  for (const l of LANGS) {
    for (const k of ['blood_empty_sub', 'blood_empty_sub_premium']) {
      assert.match(T[l][k], /PDF/, `${l}.${k}`);
      assert.match(T[l][k], PHOTO, `${l}.${k}`);
      assert.doesNotMatch(T[l][k], /biomarc|biomarq|Biomarker|marcatori/i, `${l}.${k}`);
    }
    const a = faqA(l, 'body_lab_scan');
    assert.match(a, PHOTO, l);
    assert.doesNotMatch(a, TAKE, l);
    if (l !== 'en') assert.doesNotMatch(a, /LabCorp|Quest/, l);
    assert.doesNotMatch(T[l].pw_prev_scan_title, /^(Uma foto|One photo|Una foto|Une photo|Ein Foto|Una foto)/i, l);
  }
  assert.equal(T.pt.pw_prev_scan_title, 'Um exame enviado, todos os valores');
});
