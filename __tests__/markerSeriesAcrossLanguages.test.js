'use strict';
// 2026-12-06 (Website session, exam log by marker): "Testosterona total" (typed by hand, or a report read in
// Portuguese) and "Total Testosterone" (the scan's English name) became TWO series that both showed as
// "Testosterona total": canonicalMarker merged only case, punctuation and word order, and the display table
// (lib/markerNames) was keyed by the English name only. A name in any language column of the table, or a
// synonym row that shares a name with it (Platelets / Platelet Count, TSH / Thyroid Stimulating Hormone),
// is the same marker: one key, one chart, one star. Names outside the table keep their own key.
const test = require('node:test');
const assert = require('node:assert/strict');
const { canonicalMarker, markerSeries } = require('../lib/exportRecords');
const { markerLabel } = require('../lib/markerNames');

test('the same marker stored in different languages is one key', () => {
  const en = canonicalMarker('Total Testosterone');
  for (const n of ['Testosterona total', 'Testostérone totale', 'Testosteron gesamt', 'Testosterone totale', 'Testosterone, Total', 'TESTOSTERONE TOTAL'])
    assert.equal(canonicalMarker(n), en, n);
  assert.equal(canonicalMarker('Hemoglobina'), canonicalMarker('Hemoglobin'));
  assert.equal(canonicalMarker('Plaquetas'), canonicalMarker('Platelet Count'));
  assert.equal(canonicalMarker('Platelets'), canonicalMarker('Platelet Count'));
  assert.equal(canonicalMarker('Thyroid Stimulating Hormone'), canonicalMarker('TSH'));
});

test('different markers and names outside the table stay apart', () => {
  assert.notEqual(canonicalMarker('Testosterona total'), canonicalMarker('Testosterona livre'));
  assert.notEqual(canonicalMarker('Linfócitos'), canonicalMarker('Linfócitos (absolutos)'));
  assert.equal(canonicalMarker('Meu exame próprio'), 'exame meu próprio');
  assert.equal(canonicalMarker(''), '');
});

test('one series per marker whatever language each reading was saved in, shown in the app language', () => {
  const rows = [
    { marker: 'Total Testosterone', value: 600, unit: 'ng/dL', report_date: '2026-10-01' },
    { marker: 'Testosterona total', value: 700, unit: 'ng/dL', report_date: '2026-11-01' },
    { marker: 'Platelets', value: 250, unit: '10^3/uL', report_date: '2026-10-01' },
    { marker: 'Plaquetas', value: 260, unit: '10^3/uL', report_date: '2026-11-01' },
  ];
  const s = markerSeries(rows, { language: 'pt' });
  assert.equal(s.length, 2);
  const tt = s.find((x) => x.display === 'Testosterona total');
  assert.deepEqual(tt.points.map((p) => p.value), [600, 700]);
  assert.equal(s.find((x) => x.display === 'Plaquetas').points.length, 2);
  const en = markerSeries(rows, { language: 'en' });
  assert.ok(en.some((x) => x.display === 'Testosterone, Total' || x.display === 'Total Testosterone'));
});

test('a name saved in another language shows in the app language; English keeps its own synonym', () => {
  assert.equal(markerLabel('Testosterona total', 'fr'), 'Testostérone totale');
  assert.equal(markerLabel('Testosterona total', 'en'), 'Testosterone, Total');
  assert.equal(markerLabel('Platelet Count', 'pt'), 'Plaquetas');
  assert.equal(markerLabel('Total Testosterone', 'en'), 'Total Testosterone');
  assert.equal(markerLabel('Meu exame próprio', 'en'), 'Meu exame próprio');
});
