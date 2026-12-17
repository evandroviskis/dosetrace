'use strict';
// Insulin diary pure rules (lib/insulinDiary.js, lib/insulinCatalog.js): DI-4, DI-5, DI-8, DI-9,
// DI-10, DI-14, DI-15, DI-16, DI-17, DI-19, DI-20, DI-21, DI-24, DI-25, DI-26.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../lib/insulinDiary');
const C = require('../lib/insulinCatalog');

const NOW = new Date(2026, 11, 11, 12, 48).getTime();

test('DI-4: the picker has the 14 insulins of the picture, in Basal / Rápida / Pré-misturas order', () => {
  const ids = C.INSULIN_PICKER.map((e) => e.id);
  assert.equal(ids.length, 14);
  assert.equal(new Set(ids).size, 14);
  const kinds = C.pickerSections('').map((g) => [g.kind, g.items.length]);
  assert.deepEqual(kinds, [['basal', 6], ['rapid', 6], ['premix', 2]]);
  assert.ok(C.pickerSections('').find((g) => g.kind === 'rapid').items.some((e) => e.id === 'rtu_insulin_regular'), 'Regular is a rapid');
});

test('DI-4: search finds by brand, generic line and alias', () => {
  const t = (k) => ({ rtu_insulin_lantus: 'Lantus', ins_generic_glargine: 'glargina', rtu_insulin_novorapid: 'NovoRapid' }[k] || k);
  const ids = (q) => C.pickerSections(q, t).flatMap((g) => g.items.map((e) => e.id));
  assert.ok(ids('lan').includes('rtu_insulin_lantus'));
  assert.ok(ids('glargina').includes('rtu_insulin_lantus'));
  assert.ok(ids('novolog').includes('rtu_insulin_novorapid'));
  assert.deepEqual(ids('zzz'), []);
});

test('DI-10: the four existing ids and every new brand are catalog insulins, by id or by name/alias', () => {
  for (const id of ['rtu_insulin_lispro', 'rtu_insulin_aspart', 'rtu_insulin_glargine', 'rtu_insulin_degludec', ...C.INSULIN_PICKER.map((e) => e.id)]) {
    assert.equal(D.isInsulinCompound({ compoundId: id }), true, id);
  }
  for (const n of ['Lantus', ' humalog ', 'NovoLog', 'Toujeo', 'Insulina Glargina', 'Humulin R', 'Humalog Mix 75/25']) {
    assert.equal(D.isInsulinCompound({ name: n }), true, n);
  }
  assert.equal(D.isInsulinCompound({ compoundId: 'rtu_semaglutide' }), false);
  assert.equal(D.isInsulinCompound({ name: 'BPC-157' }), false);
});

test('DI-9: an unknown typed name asks "É uma insulina?"; a catalog insulin or known compound never asks', () => {
  assert.equal(D.needsInsulinQuestion({ name: 'Insulina Glargina Biomm' }), true, 'the picture example: not a substring match');
  assert.equal(D.needsInsulinQuestion({ name: 'Lantus' }), false);
  assert.equal(D.needsInsulinQuestion({ compoundId: 'rtu_insulin_lispro', name: '' }), false);
  assert.equal(D.needsInsulinQuestion({ compoundId: 'rtu_semaglutide' }), false);
  assert.equal(D.needsInsulinQuestion({ name: '   ' }), false);
  assert.equal(D.needsInsulinQuestion({ name: 'BPC-157' }, { isKnownName: (n) => n === 'BPC-157' }), false);
});

test('catalog kinds: basal, rapid, premix', () => {
  assert.equal(D.catalogKind({ compoundId: 'rtu_insulin_tresiba' }), 'basal');
  assert.equal(D.catalogKind({ name: 'Fiasp' }), 'rapid');
  assert.equal(D.catalogKind({ name: 'NovoMix 30' }), 'premix');
  assert.equal(D.catalogKind({ name: 'unknown' }), null);
});

test('DI-14: units are read as typed (comma decimals per language), never rounded or capped', () => {
  assert.equal(D.parseUnits('6', 'pt'), 6);
  assert.equal(D.parseUnits('4,5', 'pt'), 4.5);
  assert.equal(D.parseUnits('4.5', 'en'), 4.5);
  assert.equal(D.parseUnits('120', 'en'), 120);
  assert.equal(D.parseUnits('', 'en'), null);
  assert.equal(D.parseUnits('0', 'en'), null);
  assert.equal(D.parseUnits('abc', 'en'), null);
});

test('DI-16: the check line appears strictly above 50 U and never blocks the save', () => {
  assert.equal(D.checkLineUnits(50), null);
  assert.equal(D.checkLineUnits(50.5), 50.5);
  assert.equal(D.checkLineUnits(60), 60);
  const p = { id: 8 };
  const plan = D.planInsulinSave({ picks: [{ protocol: p, unitsText: '60', on: true }], nowMs: NOW });
  assert.equal(plan.ok, true);
  assert.equal(plan.doses[0].dose_amount, 60, 'saves exactly what was typed');
});

test('DI-15: "Quando" can be earlier, never the future', () => {
  assert.equal(D.clampWhen(NOW - 3600000, NOW), NOW - 3600000);
  assert.equal(D.clampWhen(NOW + 3600000, NOW), NOW);
  assert.equal(D.clampWhen(NaN, NOW), NOW);
});

test('DI-19: one dose row per marked insulin (typed units, U), plus one entry only when glucose, meal or note is given', () => {
  const hum = { id: 7 }, lan = { id: 8 };
  const plan = D.planInsulinSave({
    picks: [{ protocol: hum, unitsText: '6', on: true }, { protocol: lan, unitsText: '18', on: true }],
    glucoseText: '112', glucoseUnit: 'mg/dL', meal: 'Café da manhã', note: '', whenMs: NOW, nowMs: NOW, language: 'pt',
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.doses.map((d) => [d.protocol_id, d.dose_amount, d.dose_unit]), [[7, 6, 'U'], [8, 18, 'U']]);
  assert.equal(new Set(plan.doses.map((d) => d.logged_at)).size, 1, 'one moment for the whole save');
  assert.deepEqual(plan.entry, { glucose_value: 112, glucose_unit: 'mg/dL', meal: 'Café da manhã', note: null, logged_at: new Date(NOW).toISOString() });
  const bare = D.planInsulinSave({ picks: [{ protocol: hum, unitsText: '6', on: true }], nowMs: NOW });
  assert.equal(bare.entry, null);
  assert.equal(D.planInsulinSave({ picks: [{ protocol: hum, unitsText: '', on: true }], nowMs: NOW }).ok, false);
  assert.equal(D.planInsulinSave({ picks: [{ protocol: hum, unitsText: '6', on: false }], nowMs: NOW }).ok, false);
});

test('DI-17: glucose keeps its unit, never converted', () => {
  const hum = { id: 7 };
  const plan = D.planInsulinSave({ picks: [{ protocol: hum, unitsText: '6', on: true }], glucoseText: '6,2', glucoseUnit: 'mmol/L', nowMs: NOW, language: 'de' });
  assert.equal(plan.entry.glucose_value, 6.2);
  assert.equal(plan.entry.glucose_unit, 'mmol/L');
  assert.equal(D.glucoseUnitOf('xyz'), 'mg/dL');
});

test('DI-20: a glucose-only reading needs a value and saves without insulin', () => {
  assert.equal(D.planGlucoseSave({ glucoseText: '', nowMs: NOW }).ok, false);
  const g = D.planGlucoseSave({ glucoseText: '58', glucoseUnit: 'mg/dL', note: 'Suco de laranja', whenMs: NOW, nowMs: NOW });
  assert.deepEqual(g.entry, { glucose_value: 58, glucose_unit: 'mg/dL', meal: null, note: 'Suco de laranja', logged_at: new Date(NOW).toISOString() });
});

test('DI-25: diary rows join doses to their entry, keep glucose-only rows, newest first, by day', () => {
  const t = (h, m, d = 11) => new Date(2026, 11, d, h, m).toISOString();
  const entries = [
    { id: 1, client_id: 'c1', logged_at: t(7, 42), glucose_value: 112, glucose_unit: 'mg/dL', meal: 'Café da manhã' },
    { id: 2, client_id: 'c2', logged_at: t(23, 10, 10), glucose_value: 58, glucose_unit: 'mg/dL', note: 'Suco de laranja' },
    { id: 3, client_id: 'c3', logged_at: t(9, 0, 10), glucose_value: 70, glucose_unit: 'mg/dL', removed_at: t(9, 1, 10) },
  ];
  const doses = [
    { id: 10, protocol_id: 7, outcome: 'Taken', logged_at: t(7, 42), dose_amount: 6, diary_entry_id: 'c1' },
    { id: 11, protocol_id: 8, outcome: 'Taken', logged_at: t(7, 42), dose_amount: 18, diary_entry_id: 'c1' },
    { id: 12, protocol_id: 7, outcome: 'Taken', logged_at: t(12, 48), dose_amount: 7 },
  ];
  const nameOf = (id) => ({ 7: 'Humalog', 8: 'Lantus' }[id]);
  const rows = D.diaryRows({ doses, entries, nameOf });
  assert.deepEqual(rows.map((r) => [new Date(r.atMs).getHours(), r.doses.map((d) => d.name + ' ' + d.units).join(' · '), r.glucose]), [
    [12, 'Humalog 7', null],
    [7, 'Humalog 6 · Lantus 18', 112],
    [23, '', 58],
  ]);
  const days = D.groupByDay(rows);
  assert.deepEqual(days.map((g) => [g.dayKey, g.rows.length]), [['2026-12-11', 2], ['2026-12-10', 1]]);
});

test('DI-25: two insulins saved together without an entry are one row', () => {
  const at = new Date(NOW).toISOString();
  const rows = D.diaryRows({ doses: [{ id: 1, protocol_id: 7, outcome: 'Taken', logged_at: at, dose_amount: 6 }, { id: 2, protocol_id: 8, outcome: 'Taken', logged_at: at, dose_amount: 18 }], entries: [], nameOf: (id) => (id === 7 ? 'Humalog' : 'Lantus') });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].doses.length, 2);
});

test('DI-24: the hub summary is only the last time and the 7-day count, no glucose', () => {
  assert.equal(D.hubSummary([], NOW), null);
  const rows = [{ atMs: NOW - 1000, glucose: 131 }, { atMs: NOW - 2 * 86400000 }, { atMs: NOW - 9 * 86400000 }];
  const s = D.hubSummary(rows, NOW);
  assert.deepEqual(Object.keys(s).sort(), ['lastMs', 'weekCount']);
  assert.equal(s.lastMs, NOW - 1000);
  assert.equal(s.weekCount, 2);
});

test('DI-26: deleting a row removes its dose rows and its entry', () => {
  assert.deepEqual(D.rowDeletePlan({ doses: [{ id: 10 }, { id: 11 }], entryId: 1 }), { doseIds: [10, 11], entryId: 1 });
  assert.deepEqual(D.rowDeletePlan({ doses: [], entryId: 2 }), { doseIds: [], entryId: 2 });
  assert.deepEqual(D.rowDeletePlan(null), { doseIds: [], entryId: null });
});

test('DI-8: freeLimitCount — every active insulin together counts as 1', () => {
  const ins = (id, extra = {}) => ({ id, is_insulin: 1, active: 1, ...extra });
  const other = (id, extra = {}) => ({ id, active: 1, ...extra });
  assert.equal(D.freeLimitCount([]), 0);
  assert.equal(D.freeLimitCount([ins(1)]), 1);
  assert.equal(D.freeLimitCount([ins(1), ins(2), ins(3)]), 1);
  assert.equal(D.freeLimitCount([ins(1), ins(2), other(3)]), 2);
  assert.equal(D.freeLimitCount([other(3), other(4)]), 2);
  assert.equal(D.freeLimitCount([ins(1, { active: 0 }), other(3)]), 1, 'an ended insulin does not count');
  assert.equal(D.freeLimitCount([ins(1, { deleted_at: 'x' })]), 0);
});

test('DI-8: adding a second insulin never adds to the count; the first insulin does', () => {
  const list = [{ id: 1, is_insulin: 1, active: 1 }];
  assert.equal(D.addsToFreeCount(list, { is_insulin: 1 }), false);
  assert.equal(D.addsToFreeCount([], { is_insulin: 1 }), true);
  assert.equal(D.addsToFreeCount([{ id: 2, active: 1 }], { is_insulin: 1 }), true);
  assert.equal(D.addsToFreeCount(list, { is_insulin: 0 }), true);
});

test('DI-21: no module of the diary names a glucose band, range, average, colour or alert', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['lib/insulinDiary.js', 'lib/insulinCatalog.js']) {
    const code = fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    for (const w of ['average', 'mean', 'target', 'range', 'hypo', 'hyper', 'high', 'low', 'color', 'colour', 'alert', 'band']) {
      assert.ok(!new RegExp('\\b' + w + '\\b', 'i').test(code), f + ' has "' + w + '"');
    }
  }
});

test('review fix 3: closing a sheet with anything typed asks before discarding (the DTSheet of the app, no system alert)', () => {
  const D = require('../lib/insulinDiary');
  assert.equal(D.hasTypedInput({ units: {}, glucose: '', note: '', meal: null }), false);
  assert.equal(D.hasTypedInput({ units: { 8: '' }, glucose: '  ', note: ' ', meal: null }), false);
  assert.equal(D.hasTypedInput({ units: { 8: '12' } }), true);
  assert.equal(D.hasTypedInput({ glucose: '110' }), true);
  assert.equal(D.hasTypedInput({ note: 'x' }), true);
  assert.equal(D.hasTypedInput({ meal: 'lunch' }), true);
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../screens/components/InsulinSheets.js'), 'utf8');
  assert.ok(!/Alert\.alert/.test(src), 'no system alert');
  assert.equal((src.match(/<DTSheet config=\{discard(Dose|Glucose)\}/g) || []).length, 1, 'the dose sheet asks (the measurement sheet: see below)');
  assert.equal((src.match(/onPress=\{tryClose(Dose|Glucose)\}/g) || []).length, 2, 'scrim and X of the sheet');
  assert.equal((src.match(/onRequestClose=\{tryClose(Dose|Glucose)\}/g) || []).length, 1);
  assert.equal((src.match(/onAccessibilityEscape=\{tryClose(Dose|Glucose)\}/g) || []).length, 1);
  const meas = require('node:fs').readFileSync(require('node:path').join(__dirname, '../screens/components/MeasurementSheet.js'), 'utf8');
  assert.match(meas, /<DTSheet config=\{discard\}/);
  assert.equal((meas.match(/onPress=\{tryClose\}/g) || []).length, 2, 'scrim and X');
  assert.match(meas, /onRequestClose=\{tryClose\}/);
  assert.ok(!/Alert\.alert/.test(meas), 'no system alert');
});
