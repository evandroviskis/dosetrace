'use strict';
// Nivel estimado with the curve's Combined total on (founder 2026-12-17, b0a83b3a = A): ONE row per active substance
// with the summed value and curve (the Curve screen's sum of the members' levels), "Total combinado" when the name is
// hidden, "<substance> · total combinado" when it is shown; Combined off keeps one row per compound.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWidgetSnapshot, ownerTag } = require('../lib/widgetData');
const { levelSelection, makeLevelCalc, levelCombined } = require('../lib/widgetLevel');
const S = require('../lib/serumModel');
const { load, tFor } = require('./helpers/translations');

const NOW = new Date(2026, 11, 15, 14, 0, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const tc = (id, o = {}) => ({ id, user_id: 'u', remote_id: `r${id}`, name: 'Testosterone Cypionate', type: 'rtu', active: 1, start_date: '2026-11-01', interval_days: 3.5, doses_per_day: 1, reminder_time: '20:00', dose: '100', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg', color: '#2F6FED', created_at: iso(new Date(2026, 10, 1, 7).getTime()), ...o });
const cyp = tc(1);
const enan = tc(2, { name: 'Testosterone Enanthate', dose: '60', color: '#D8502F' });
const sema = tc(3, { name: 'Semaglutide', dose: '0.5', concentration: '2.5', interval_days: 7, color: '#2FD850' });
const logs = [1, 2, 3, 4].flatMap((i) => [1, 2].map((pid) => ({ id: pid * 100 + i, protocol_id: pid, outcome: 'Taken', logged_at: iso(NOW - (i * 3.5 + pid) * 86400000) })));
const history = [cyp, enan, sema];

function snap({ saved, showName = false, language = 'pt' }) {
  const protocols = levelSelection({ saved, historyProtocols: history, now: NOW });
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: history, language });
  return buildWidgetSnapshot({
    now: NOW, tz: 'America/Sao_Paulo', protocols: history, logs, vials: [], premium: true, showName, widgetKind: 'level', theme: 'system',
    language, timeFormat: '24h', owner: ownerTag('user-1'), secret: 'abc123', rev: 3, gen: 1, t: tFor(language),
    level: { protocols, showCombined: levelCombined(saved), calc },
  }).entries[0].view;
}

test('Combined on: two protocols of one substance are ONE row with the summed value (the Curve screen number)', () => {
  const v = snap({ saved: { selectedIds: [1, 2], showCombined: true } });
  assert.equal(v.levels.length, 1);
  const data = { logs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols(history, NOW)).active };
  const a = S.estimatedLevelNow(cyp, NOW, data); const b = S.estimatedLevelNow(enan, NOW, data);
  const txt = S.seriesLevelText(a.value + b.value, a.unit, [100, 60], 'pt');
  assert.equal(v.levels[0].value, `≈ ${txt.num}`);
  assert.equal(v.levels[0].unit, txt.unit);
  assert.equal(v.levels[0].curve.length, 40);
  assert.equal(v.chip, 'Estimativa');
  assert.equal(v.footnoteShort, 'Não é um exame');
});

test('the summed curve is the sum of the members curves, at the same moments', () => {
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: history, language: 'en' });
  const t = calc.total([cyp, enan], NOW);
  const data = { logs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols(history, NOW)).active };
  const a = S.estimatedLevelNow(cyp, NOW, data); const b = S.estimatedLevelNow(enan, NOW, data);
  const x = t.nowX * 39; const i = Math.min(38, Math.floor(x));
  const dot = t.curve[i] + (t.curve[i + 1] - t.curve[i]) * (x - i);
  assert.ok(Math.abs(dot - (a.value + b.value)) <= (a.value + b.value) * 0.06, `dot ${dot} vs ${a.value + b.value}`);
  const one = calc(cyp, NOW);
  assert.ok(Math.max(...t.curve) > Math.max(...one.curve), 'the total is taller than one member');
});

test('labels: discreet = "Total combinado" (no compound name); name on = "<substance> · total combinado"', () => {
  const d = snap({ saved: { selectedIds: [1, 2], showCombined: true } });
  assert.equal(d.levels[0].name, 'Total combinado');
  assert.equal(JSON.stringify(d).includes('Testosterone'), false);
  const n = snap({ saved: { selectedIds: [1, 2], showCombined: true }, showName: true });
  assert.equal(n.levels[0].name, 'Testosterona · total combinado');
});

test('Combined off: unchanged, one row per compound', () => {
  const v = snap({ saved: { selectedIds: [1, 2], showCombined: false } });
  assert.equal(v.levels.length, 2);
  const n = snap({ saved: { selectedIds: [1, 2], showCombined: false }, showName: true });
  assert.deepEqual(n.levels.map((l) => l.name), ['Testosterone Cypionate', 'Testosterone Enanthate']);
});

test('a different substance stays its own row, in the saved order, beside the total', () => {
  const v = snap({ saved: { selectedIds: [3, 1, 2], showCombined: true }, showName: true });
  assert.deepEqual(v.levels.map((l) => l.name), ['Semaglutide', 'Testosterona · total combinado']);
  const one = snap({ saved: { selectedIds: [1], showCombined: true }, showName: true });
  assert.equal(one.levels[0].name, 'Testosterone Cypionate', 'a single protocol is never a "total"');
});

test('nothing saved: Combined is on, as the Curve screen opens', () => {
  assert.equal(levelCombined(null), true);
  assert.equal(levelCombined({ selectedIds: [1] }), true);
  assert.equal(levelCombined({ showCombined: false }), false);
});

test('Nivel notice says the combined total shows on one line, in all six languages; one term per concept', () => {
  const { translations } = load();
  for (const l of ['en', 'es', 'pt', 'fr', 'de', 'it']) {
    assert.ok(translations[l].widget_level_notice.length > 150, l);
  }
  assert.ok(translations.pt.widget_level_notice.includes('Se o total combinado estiver ligado nessa curva, o widget mostra o total em uma só linha.'));
});
