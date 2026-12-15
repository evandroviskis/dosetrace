'use strict';
// Nivel estimado follows the saved curve selection (coordinator decision 2026-12-15): the same compounds, order and
// numbers as the Dose accumulation screen / Journey tile; empty or insulin-only is neutral; the saved view is only read.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { levelSelection, makeLevelCalc } = require('../lib/widgetLevel');
const S = require('../lib/serumModel');

const NOW = new Date(2026, 11, 15, 14, 0, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const tc = (id, o = {}) => ({ id, user_id: 'u', name: 'Testosterone Cypionate', type: 'rtu', active: 1, start_date: '2026-11-01', interval_days: 3.5, doses_per_day: 1, reminder_time: '20:00', dose: '100', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg', created_at: iso(new Date(2026, 10, 1, 7).getTime()), ...o });
const rows = (pid) => [3, 7, 10, 14].map((d, i) => ({ id: 500 + i, protocol_id: pid, outcome: 'Taken', logged_at: iso(NOW - d * 86400000) }));

test('follows the saved selection and keeps its order', () => {
  const list = [tc(1), tc(2, { name: 'Semaglutide', type: 'rtu', dose: '0.5', concentration: '2.5' }), tc(3)];
  const sel = levelSelection({ saved: { selectedIds: [3, 1] }, historyProtocols: list, now: NOW });
  assert.deepEqual(sel.map((p) => p.id), [3, 1]);
});

test('an empty or missing saved selection is neutral: the widget never picks a default compound', () => {
  const list = [tc(1)];
  assert.deepEqual(levelSelection({ saved: null, historyProtocols: list, now: NOW }), []);
  assert.deepEqual(levelSelection({ saved: { selectedIds: [] }, historyProtocols: list, now: NOW }), []);
  assert.deepEqual(levelSelection({ saved: { selectedIds: [99] }, historyProtocols: list, now: NOW }), [], 'a remembered compound that is gone is dropped, not replaced');
});

test('an insulin has no curve: an insulin-only selection is empty (WG-20)', () => {
  const ins = tc(4, { name: 'Lantus', is_insulin: 1, insulin_kind: 'basal' });
  assert.deepEqual(levelSelection({ saved: { selectedIds: [4] }, historyProtocols: [ins], now: NOW }), []);
  const mixed = levelSelection({ saved: { selectedIds: [4, 1] }, historyProtocols: [ins, tc(1)], now: NOW });
  assert.ok(mixed.every((p) => p.id !== 4));
});

test('the number is the one the Curve screen and the Journey tile give for the same data and moment (WG-18)', () => {
  const p = tc(1);
  const logs = rows(1);
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: [p], language: 'en' });
  const v = calc(p, NOW);
  const direct = S.estimatedLevelNow(p, NOW, { logs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols([p], NOW)).active });
  assert.ok(direct && direct.value > 0);
  const txt = S.seriesLevelText(direct.value, direct.unit, [100], 'en');
  assert.equal(v.value, `≈ ${txt.num}`);
  assert.equal(v.unit, txt.unit);
  assert.equal(v.curve.length, 40);
  assert.ok(v.nowX > 0 && v.nowX < 1);
});

test('the sparkline is sampled once per protocol; a later moment only moves the value and "now"', () => {
  const p = tc(1);
  const calc = makeLevelCalc({ anchor: NOW, logs: rows(1), historyProtocols: [p], language: 'pt' });
  const a = calc(p, NOW);
  const b = calc(p, NOW + 6 * 3600000);
  assert.equal(a.curve, b.curve);
  assert.ok(b.nowX > a.nowX);
});

test('the widget only reads the saved curve view: lib/widgetLevel never writes or resets it', () => {
  const src = fs.readFileSync(require('path').join(__dirname, '..', 'lib', 'widgetLevel.js'), 'utf8');
  assert.doesNotMatch(src, /saveCurveView|setItem|restoreCurveView/);
});
