'use strict';
// Founder pick B (decisions panel nº 220, 2026-12-03; docs/design/oferta-leituras-ia.html): the
// "Leituras com IA" row of the "Grátis e Premium" sheet shrank on Android to about 55% to fit one line
// ("Leituras com IA (exames, vacinas, frascos)"), and on the iPhone it stopped at 85% and cut the end.
// Option B: the short name on one line at the normal size and, under it, a smaller detail line in ink3
// with the words approved on 2026-11-30 (no parentheses). The paywall row is the same thing, so it
// carries the same name and detail (one name for one thing). Never shrunk; the detail may wrap (de).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const L6 = ['pt', 'en', 'es', 'fr', 'de', 'it'];

const NAME = { pt: 'Leituras com IA', en: 'AI scans', es: 'Escaneos con IA', fr: 'Scans IA', de: 'KI-Scans', it: 'Scansioni IA' };
const DETAIL = {
  pt: 'exames, vacinas, frascos',
  en: 'labs, vaccines, vials',
  es: 'análisis, vacunas, viales',
  fr: 'analyses, vaccins, flacons',
  de: 'Labor, Impfungen, Fläschchen',
  it: 'analisi, vaccini, flaconi',
};

test('LIA-1: the short name and the detail, as approved, in all 6 languages; no parentheses', () => {
  for (const l of L6) {
    assert.equal(T[l].eo_cmp_ai_reads, NAME[l], `${l} name`);
    assert.equal(T[l].eo_cmp_ai_reads_detail, DETAIL[l], `${l} detail`);
    assert.doesNotMatch(T[l].eo_cmp_ai_reads + T[l].eo_cmp_ai_reads_detail, /[()]/, l);
  }
});

test('LIA-2: one name for one thing: the paywall row has the same name and detail as the sheet', () => {
  for (const l of L6) {
    assert.equal(T[l].pw_scans_row, T[l].eo_cmp_ai_reads, `${l} name`);
    assert.equal(T[l].pw_scans_row_detail, T[l].eo_cmp_ai_reads_detail, `${l} detail`);
  }
});

test('LIA-3: the row models carry the detail (sheet and paywall), only on the AI-scans row', () => {
  const t = (k) => T.pt[k] || k;
  const sheet = require('../lib/entryOffer').freePremiumRows(t, { freeProtocols: 1 });
  const ai = sheet.find((r) => r.icon === 'scan');
  assert.equal(ai.label, 'Leituras com IA');
  assert.equal(ai.detail, 'exames, vacinas, frascos');
  assert.equal(sheet.filter((r) => r.detail).length, 1);
  const pw = require('../lib/paywallPlans').comparisonRows(t, { freeFoodDays: 7 });
  const row = pw.find((r) => r.label === 'Leituras com IA');
  assert.ok(row, 'paywall scans row');
  assert.equal(row.detail, 'exames, vacinas, frascos');
  assert.equal(pw.filter((r) => r.detail).length, 1);
});

test('LIA-4: both screens draw the detail under the name in ink3, smaller, never shrunk to fit', () => {
  const eo = read('screens', 'EntryOfferScreen.js');
  // the row with a detail: name + detail in a column, no adjustsFontSizeToFit / minimumFontScale on either
  const m = eo.match(/r\.detail \? \(([\s\S]*?)\) : \(/);
  assert.ok(m, 'EntryOfferScreen renders r.detail in its own branch');
  assert.match(m[1], /\{r\.label\}/);
  assert.match(m[1], /s\.cmpDetail[\s\S]*\{r\.detail\}/);
  assert.doesNotMatch(m[1], /adjustsFontSizeToFit|minimumFontScale|numberOfLines/);
  assert.match(eo, /cmpDetail: \{[^}]*fontSize: 12[^}]*color: c\.ink3/);
  const pw = read('screens', 'PaywallScreen.js');
  const p = pw.match(/r\.detail \? \(([\s\S]*?)\) : \(/);
  assert.ok(p, 'PaywallScreen renders r.detail in its own branch');
  assert.match(p[1], /\{r\.label\}/);
  assert.match(p[1], /s\.cmpDetail[\s\S]*\{r\.detail\}/);
  assert.doesNotMatch(p[1], /adjustsFontSizeToFit|minimumFontScale|numberOfLines/);
  assert.match(pw, /cmpDetail: \{[^}]*fontSize: 13[^}]*color: c\.ink3/);
});
