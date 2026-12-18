'use strict';
// Nivel estimado follows the saved curve selection (coordinator decision 2026-12-15): the same compounds, order and
// numbers as the Dose accumulation screen / Journey tile; empty or insulin-only is neutral; the saved view is only read.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { levelSelection, makeLevelCalc } = require('../lib/widgetLevel');
const S = require('../lib/serumModel');
const { restoreCurveView } = require('../lib/curveView');
const D = require('../lib/doseInBody');
const { tFor } = require('./helpers/translations');

const NOW = new Date(2026, 11, 15, 14, 0, 0).getTime();
const iso = (ms) => new Date(ms).toISOString();
const tc = (id, o = {}) => ({ id, user_id: 'u', name: 'Testosterone Cypionate', type: 'rtu', active: 1, start_date: '2026-11-01', interval_days: 3.5, doses_per_day: 1, reminder_time: '20:00', dose: '100', dose_unit: 'mg', concentration: '200', concentration_unit: 'mg', created_at: iso(new Date(2026, 10, 1, 7).getTime()), ...o });
const rows = (pid) => [3, 7, 10, 14].map((d, i) => ({ id: 500 + i, protocol_id: pid, outcome: 'Taken', logged_at: iso(NOW - d * 86400000) }));

test('follows the saved selection and keeps its order', () => {
  const list = [tc(1), tc(2, { name: 'Semaglutide', type: 'rtu', dose: '0.5', concentration: '2.5' }), tc(3)];
  const sel = levelSelection({ saved: { selectedIds: [3, 1] }, historyProtocols: list, now: NOW });
  assert.deepEqual(sel.map((p) => p.id), [3, 1]);
});

test('no saved selection: the widget shows the curve screen default, from the same function (restoreCurveView)', () => {
  const list = [tc(1), tc(3)];
  const { active } = S.splitCurveProtocols(S.curveHistoryProtocols(list, NOW));
  const unitOf = (id) => { const p = active.find((x) => x.id === id); return p ? S.curveAxisKind(S.curveEntryOf(p)) : null; };
  const curve = restoreCurveView({ saved: null, active, unitOf }).selectedIds;
  assert.deepEqual(curve, [1]);
  for (const saved of [null, {}, { selectedIds: [] }, { selectedIds: [99] }]) {
    assert.deepEqual(levelSelection({ saved, historyProtocols: list, now: NOW }).map((p) => p.id), curve, JSON.stringify(saved));
  }
  const src = fs.readFileSync(require.resolve('../lib/widgetLevel'), 'utf8');
  const screen = fs.readFileSync(require.resolve('../screens/SerumCurveScreen'), 'utf8');
  assert.match(src, /restoreCurveView/);
  assert.match(screen, /restoreCurveView\(/);
});

test('one testosterone protocol and nothing saved: the widget has its level row (same value as the curve default)', () => {
  const p = tc(1);
  const sel = levelSelection({ saved: null, historyProtocols: [p], now: NOW });
  assert.deepEqual(sel.map((x) => x.id), [1]);
  const calc = makeLevelCalc({ anchor: NOW, logs: rows(1), historyProtocols: [p], language: 'en', t: tFor('en') });
  assert.ok(calc(sel[0], NOW));
});

test('no protocol at all is neutral', () => {
  assert.deepEqual(levelSelection({ saved: null, historyProtocols: [], now: NOW }), []);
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
  const calc = makeLevelCalc({ anchor: NOW, logs, historyProtocols: [p], language: 'en', t: tFor('en') });
  const v = calc(p, NOW);
  const direct = S.estimatedLevelNow(p, NOW, { logs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols([p], NOW)).active });
  assert.ok(direct && direct.value > 0);
  // DB-9: the app shows the amount in the body (here a band), so the widget shows that, not the release number.
  const bp = D.bodyLevelParts(direct.body, { t: tFor('en'), language: 'en', unit: direct.unit, parent: direct.parent, doses: [100] });
  assert.equal(v.value, bp.num);
  assert.equal(v.unit, 'mg');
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
  assert.doesNotMatch(src, /saveCurveView|setItem/);
});

// ── Pharmacometrics review of 1.3.3 (2026-12-17) ──────────────────────────────────────────────────────────────
const { levelWindow } = require('../lib/widgetLevel');
const { doseInCurveUnit } = require('../lib/halfLives');
const HR = 3600000;
const ipa = (o = {}) => tc(9, { name: 'Ipamorelin', interval_days: 1, reminder_time: '12:00', dose: '200', dose_unit: 'mcg', concentration: '1', concentration_unit: 'mg', ...o });
const ipaLogs = [1, 2].map((d, i) => ({ id: 700 + i, protocol_id: 9, outcome: 'Taken', logged_at: iso(new Date(2026, 11, 15 - d, 12, 0, 0).getTime()), dose_amount: 0.2, dose_unit: 'mg' }));

test('the line and the number come from the same doses: an unlogged due dose and the plan never lift the line (AD-96 B)', () => {
  const p = ipa();
  const calc = makeLevelCalc({ anchor: NOW, logs: ipaLogs, historyProtocols: [p], language: 'en' });
  const data = { logs: ipaLogs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols([p], NOW)).active };
  const r = calc(p, NOW);
  const w = levelWindow(S.curveEntryOf(p), NOW);
  const entry = S.curveEntryOf(p);
  const factor = S.displayScale(S.curveUnit ? S.curveUnit(entry) : 'mg', [doseInCurveUnit(200, 'mcg', entry)]).factor;
  let checked = 0;
  for (let i = 0; i < 40; i++) {
    const t = w.start + ((w.end - w.start) * i) / 39;
    if (t < NOW) continue;
    const n = S.estimatedLevelNow(p, t, data).value * factor;
    assert.ok(Math.abs(r.curve[i] - n) <= Math.max(0.002, n * 0.002), `line at +${Math.round((t - NOW) / HR)} h = ${r.curve[i]}, number = ${n}`);
    checked++;
  }
  assert.ok(checked > 15);
  assert.ok(r.curve[Math.ceil(r.nowX * 39) + 20] < r.curve[Math.floor(r.nowX * 39)], 'the forward part only decays (no planned dose)');
});

test('the dot sits on the printed value for every moment of the 48 h horizon (interpolated line vs number)', () => {
  const p = ipa();
  const calc = makeLevelCalc({ anchor: NOW, logs: ipaLogs, historyProtocols: [p], language: 'en' });
  const data = { logs: ipaLogs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols([p], NOW)).active };
  const entry = S.curveEntryOf(p);
  const factor = S.displayScale('mg', [doseInCurveUnit(200, 'mcg', entry)]).factor;
  for (let h = 0; h <= 47; h += 3) {
    const T = NOW + h * HR;
    const r = calc(p, T);
    assert.ok(r.nowX >= 0 && r.nowX <= 1);
    const x = r.nowX * 39; const i = Math.min(38, Math.floor(x));
    const dot = r.curve[i] + (r.curve[i + 1] - r.curve[i]) * (x - i);
    const n = S.estimatedLevelNow(p, T, data).value * factor;
    assert.ok(Math.abs(dot - n) <= Math.max(0.01, n * 0.06), `+${h} h: dot ${dot} vs number ${n}`);
  }
});

test('the window follows the compound: short half-life 12 h back / 48 h ahead, under 12 h 24 h back / 48 h ahead, else 3 d / 4 d', () => {
  const A = NOW;
  assert.deepEqual(levelWindow({ hours: 2 }, A), { start: A - 12 * HR, end: A + 48 * HR });
  assert.deepEqual(levelWindow({ hours: 5.9 }, A), { start: A - 12 * HR, end: A + 48 * HR });
  assert.deepEqual(levelWindow({ hours: 6 }, A), { start: A - 24 * HR, end: A + 48 * HR });
  assert.deepEqual(levelWindow({ hours: 11.9 }, A), { start: A - 24 * HR, end: A + 48 * HR });
  assert.deepEqual(levelWindow({ hours: 12 }, A), { start: A - 3 * 86400000, end: A + 4 * 86400000 });
  assert.deepEqual(levelWindow({ hours: 192 }, A), { start: A - 3 * 86400000, end: A + 4 * 86400000 });
  assert.deepEqual(levelWindow({ hours: 2, fastHours: 0.4 }, A), { start: A - 12 * HR, end: A + 48 * HR });
  assert.deepEqual(levelWindow({ hours: 20, fastHours: 4 }, A), { start: A - 12 * HR, end: A + 48 * HR }, 'a fast body line counts like the app (curveDecaySamples)');
  assert.deepEqual(levelWindow(null, A), { start: A - 3 * 86400000, end: A + 4 * 86400000 });
});

test('the 40 uniform points are never wider than 0.577 half-lives from t1/2 3 h up (chord within 2 %), where 4.3 h aliased t1/2 <= 7 h', () => {
  for (const hours of [3, 4, 5.9, 6, 8, 11.9, 12, 20, 192]) {
    const w = levelWindow({ hours }, NOW);
    const step = (w.end - w.start) / 39 / HR;
    assert.ok(step <= 0.577 * hours + 1e-9 || hours >= 12, `t1/2 ${hours} h: step ${step.toFixed(2)} h`);
    assert.ok(w.end - NOW >= 48 * HR, 'the 48 h horizon stays inside the line');
  }
  const old = (7 * 86400000) / 39 / HR;
  assert.ok(old > 0.577 * 7, 'the old fixed 7-day window: 4.3 h, aliasing t1/2 7 h');
});

// Peak-preserving past (follow-up 1.3.3): the same doses the line uses, sampled densely.
function pastReference(p, logs, step = 60000) {
  const data = { logs, siblings: S.splitCurveProtocols(S.curveHistoryProtocols([p], NOW)).active };
  const lv = S.estimatedLevelNow(p, NOW, data);
  const w = levelWindow(lv.entry, NOW);
  const doseMg = doseInCurveUnit(parseFloat(p.dose), p.dose_unit, lv.entry);
  const doses = S.curvePlan(p, lv.entry, w.start, NOW, NOW, data).doses;
  const factor = S.displayScale(lv.unit, [doseMg]).factor;
  const lines = D.bodyLines(lv.entry);
  const bodyFactor = D.displayOf(lv.unit, [doseMg], 0).factor;
  const at = (t) => (lines ? D.bodyLevel(lines, doses, doseMg, lv.entry, t, S.levelAt).hi * bodyFactor : S.levelAt(doses, doseMg, lv.entry, t) * factor);
  let peak = 0;
  for (let t = w.start; t <= NOW; t += step) peak = Math.max(peak, at(t));
  return { w, at, peak };
}

test('short half-life: the tallest plotted point of the past is within 2 % of the true peak for every dose hour (Ipamorelin 2 h daily; old line missed it)', () => {
  for (let h = 0; h < 14; h++) {
    const p = ipa({ reminder_time: String(h).padStart(2, '0') + ':00' });
    const logs = [0, 1, 2].map((d, i) => ({ id: 700 + i, protocol_id: 9, outcome: 'Taken', logged_at: iso(new Date(2026, 11, 15 - d, h, 0, 0).getTime()), dose_amount: 0.2, dose_unit: 'mg' }));
    const r = makeLevelCalc({ anchor: NOW, logs, historyProtocols: [p], language: 'en' })(p, NOW);
    const ref = pastReference(p, logs);
    const step = (ref.w.end - ref.w.start) / 39;
    let tallest = 0;
    for (let k = 0; k < 40; k++) if (ref.w.start + step * k < NOW) tallest = Math.max(tallest, r.curve[k]);
    assert.ok(ref.peak > 0);
    assert.ok(Math.abs(tallest - ref.peak) <= ref.peak * 0.02, `dose at ${h}:00: tallest ${tallest} vs true peak ${ref.peak}`);
    assert.equal(r.curve.length, 40);
  }
});

test('normal compounds (t1/2 >= 12 h): every point equals the plain point sample within 1 %', () => {
  const p = tc(1);
  const logs = rows(1);
  const r = makeLevelCalc({ anchor: NOW, logs, historyProtocols: [p], language: 'en' })(p, NOW);
  const ref = pastReference(p, logs);
  for (let i = 0; i < 40; i++) {
    const t = ref.w.start + ((ref.w.end - ref.w.start) * i) / 39;
    const v = ref.at(t);
    assert.ok(Math.abs(r.curve[i] - v) <= Math.max(0.002, v * 0.01), `point ${i}: ${r.curve[i]} vs ${v}`);
  }
});

// iOS sparkline (targets/widget/Views.swift Sparkline) = Android (WidgetPaint.kt): zero-based scale 0 ... max * 1.1 and "now"
// at its exact fractional index. The formulas below are the ones the Swift now uses, so a 13 % fall is not a plunge and
// the dot is on the printed value.
test('iOS sparkline math (same as Android): zero-based scale, fractional now interpolated, no min-max, no snap', () => {
  const fs = require('node:fs');
  const curve = [100, 100, 100, 87, 87];
  const top = Math.max(...curve); const hi = (top > 0 ? top : 1) * 1.1; const n = curve.length;
  const h = 100; const y = (v) => h - 3 - (h - 6) * (v / hi);
  assert.ok(y(87) - y(100) < 0.2 * (h - 6), 'a 13 % fall moves the line by 13 % of the height / 1.1, not the whole height');
  const nowX = 0.4; const nowI = Math.min(Math.max(nowX, 0), 1) * (n - 1);
  const at = (i) => { const a = Math.min(Math.max(Math.trunc(i), 0), n - 1); const b = Math.min(a + 1, n - 1); return curve[a] + (curve[b] - curve[a]) * (i - a); };
  assert.equal(nowI, 1.6);
  assert.ok(Math.abs(at(nowI) - 100) < 1e-9, 'between two equal samples');
  assert.ok(Math.abs(at(2.5) - 93.5) < 1e-9, 'halfway down the step: interpolated, not snapped to 87 or 100');
  assert.equal(y(0), h - 3, 'zero sits on the baseline');
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'targets/widget/Views.swift'), 'utf8');
  const spark = src.slice(src.indexOf('struct Sparkline'), src.indexOf('struct LevelView'));
  assert.ok(spark.length > 200);
  assert.doesNotMatch(spark, /curve\.min\(\)/, 'no min-max normalization');
  assert.doesNotMatch(spark, /\.rounded\(\)/, 'no snap of "now" to a whole sample');
  assert.match(spark, /\* 1\.1/, 'zero-based, headroom 1.1 like Android');
  assert.match(spark, /func at\(/, 'fractional interpolation like Android at(i)');
});
