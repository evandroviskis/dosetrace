'use strict';
// Nivel estimado = the app's "agora" value (WG-18) now that every level shows the amount in the body (DB-9,
// docs/specs/dose-in-body.md): a band, a ceiling or a single number, never the release model's raw number. Found on
// an Android dt1 widget: two testosterone esters read "≈ 174 mg" while the curve screen said "entre 0,12 e 1,1 mg".
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../lib/serumModel');
const D = require('../lib/doseInBody');
const { makeLevelCalc } = require('../lib/widgetLevel');
const { tFor } = require('./helpers/translations');

const NOW = new Date(2026, 11, 15, 14, 0, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const tc = (id, o = {}) => ({ id, user_id: 'u', remote_id: `r${id}`, name: 'Testosterone Cypionate', type: 'rtu', active: 1, start_date: '2026-11-01', interval_days: 3.5, doses_per_day: 1, reminder_time: '20:00', dose: '100', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg', color: '#2F6FED', created_at: iso(new Date(2026, 10, 1, 7).getTime()), ...o });
const cyp = tc(1);
const enan = tc(2, { name: 'Testosterone Enanthate', dose: '60', color: '#D8502F' });
const nand = tc(5, { name: 'Nandrolone Decanoate', dose: '100' });
const logsOf = (ids) => ids.flatMap((pid) => [1, 2, 3, 4].map((i) => ({ id: pid * 100 + i, protocol_id: pid, outcome: 'Taken', logged_at: iso(NOW - (i * 3.5 + pid) * 86400000) })));
const history = [cyp, enan, nand];
const logs = logsOf([1, 2, 5]);
const data = () => ({ logs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols(history, NOW)).active });
const t = tFor('en');
const calc = () => makeLevelCalc({ anchor: NOW, logs, historyProtocols: history, language: 'en', t });
const parts = (lvl, lv, doses) => D.bodyLevelParts(lvl, { t, language: 'en', unit: lv.unit, parent: lv.parent, doses });

test('one ester: the widget number is the app band (lo-hi), in the short unit', () => {
  const lv = S.estimatedLevelNow(cyp, NOW, data());
  assert.ok(lv.body && lv.body.kind === 'band', 'the app shows a band for testosterone cypionate');
  const p = parts(lv.body, lv, [100]);
  const r = calc()(cyp, NOW);
  assert.equal(r.value, p.num);
  assert.equal(r.unit, 'mg');
  assert.notEqual(r.value, S.seriesLevelText(lv.value, lv.unit, [100], 'en').num, 'not the release number');
});

test('combined ester total: the widget number is the sum of the members edges, as the curve adds them', () => {
  const a = S.estimatedLevelNow(cyp, NOW, data()); const b = S.estimatedLevelNow(enan, NOW, data());
  const sum = D.addBodyLevels([a.body, b.body]);
  const r = calc().total([cyp, enan], NOW);
  assert.equal(r.value, parts(sum, a, [100, 60]).num);
  assert.equal(r.unit, 'mg');
  const x = r.nowX * 39; const i = Math.min(38, Math.floor(x));
  const dot = r.curve[i] + (r.curve[i + 1] - r.curve[i]) * (x - i);
  assert.ok(Math.abs(dot - sum.hi) <= sum.hi * 0.06, `the line's now ${dot} is the upper edge ${sum.hi}`);
});

test('an ester with no studied body part has no number to show: no row (the app says "sem estudo")', () => {
  const lv = S.estimatedLevelNow(nand, NOW, data());
  assert.equal(lv.body.kind, 'depotOnly');
  assert.equal(calc()(nand, NOW), null);
});

test('Settings > Widget preview: a band value ("0.15–1.5") stays on one line and shrinks to fit (it wrapped and covered the title on Android dt1)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'components', 'WidgetPreview.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes('{l.value} <Text'));
  assert.ok(line, 'the level value line');
  assert.match(line, /numberOfLines=\{1\}/);
  assert.match(line, /adjustsFontSizeToFit/);
});
