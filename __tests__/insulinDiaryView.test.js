'use strict';
// The diary list's text rules (lib/insulinDiaryView.js) and the Meu corpo card (lib/bodyHub.js):
// DI-24 (the card: when it shows, the one summary line, never a glucose number),
// DI-25 (day headers, the row lines, the glucose cell), DI-26 (the delete sheet's list and the edit start).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const V = require('../lib/insulinDiaryView');
const H = require('../lib/bodyHub');

const NOW = new Date(2026, 11, 11, 13, 0).getTime();
const at = (m, d, h, mi) => new Date(2026, m - 1, d, h, mi).getTime();
const dose = (name, units, unit = 'U', id = name) => ({ id, protocolId: 1, name, units, unit });
const row = (atMs, over = {}) => ({ key: 'k' + atMs, atMs, doses: [], glucose: null, unit: null, meal: null, note: null, entryId: null, entryClientId: null, ...over });

const PT = {
  ins_hub_last: 'Último registro: {when} · {n} nesta semana',
  ins_hub_empty: 'Nada registrado ainda. Toque para começar.',
  ins_when_today: 'hoje, {time}', ins_when_yesterday: 'ontem, {time}', ins_when_date: '{date}, {time}',
  ins_day_today: 'Hoje · {date}', ins_day_yesterday: 'Ontem · {date}',
  ins_unit_u: 'U', meas_glucose: 'Glicemia', meas_pressure: 'Pressão arterial', meas_other: 'Outra medida', meas_pulse_line: 'pulso {n} bpm', meas_del_pressure: 'Pressão arterial {v} mmHg', ins_col_note: 'Nota', ins_col_meal: 'Refeição',
  ins_del_dose: '{name} {n} U', ins_del_glucose: 'Glicemia {v} {unit}', ins_del_meal: 'Refeição: {meal}', ins_del_note: 'Nota: {note}',
};
const t = (k) => (k in PT ? PT[k] : k);

// ── DI-24: the Meu corpo card ─────────────────────────────────────────────────────────────────
test('DM-1: the card is ALWAYS shown, also with no insulin and no records, and the old condition is gone', () => {
  assert.equal(typeof H.insulinCardShown, 'undefined', 'no condition any more: rebuild means replace');
  const src = fs.readFileSync(path.join(__dirname, '..', 'screens/BodyScreen.js'), 'utf8');
  assert.ok(!/insulinCardShown/.test(src));
  assert.match(src, /renderInsulinCard\(inBook && rightPage\?\.type === 'insulin'\)/);
  assert.ok(!/\?\s*renderInsulinCard/.test(src), 'drawn without a condition');
});

test('DI-24: the summary says the last entry time and the week count, today / yesterday / a date', () => {
  const rows = [row(at(12, 11, 12, 48), { glucose: 131, unit: 'mg/dL' }), row(at(12, 10, 23, 10)), row(at(12, 5, 8, 0)), row(at(12, 4, 8, 0))];
  assert.equal(H.insulinCardLine({ rows, nowMs: NOW, t, language: 'pt' }), 'Último registro: hoje, 12:48 · 3 nesta semana');
  assert.equal(H.insulinCardLine({ rows: rows.slice(1), nowMs: NOW, t, language: 'pt' }), 'Último registro: ontem, 23:10 · 2 nesta semana');
  assert.equal(H.insulinCardLine({ rows: rows.slice(2), nowMs: NOW, t, language: 'pt' }), 'Último registro: 5 de dez., 08:00 · 1 nesta semana');
});

test('DI-24: with nothing logged the card says so', () => {
  assert.equal(H.insulinCardLine({ rows: [], nowMs: NOW, t, language: 'pt' }), 'Nada registrado ainda. Toque para começar.');
});

test('DI-24: the card line never carries a glucose number', () => {
  const rows = [row(at(12, 11, 12, 48), { glucose: 987, unit: 'mg/dL', doses: [dose('Humalog', 654)] })];
  const line = H.insulinCardLine({ rows, nowMs: NOW, t, language: 'pt' });
  assert.ok(!/987|654/.test(line), line);
});

test('DI-24: the time uses the caller time text (the person 12 or 24 hour choice)', () => {
  const rows = [row(at(12, 11, 12, 48))];
  const line = H.insulinCardLine({ rows, nowMs: NOW, t, language: 'pt', timeText: (hhmm) => hhmm + ' PM' });
  assert.ok(line.includes('hoje, 12:48 PM'));
});

test('DM-1: the card sits full width under the two tiles and above Dose no corpo, with the clipboard icon, never beside an old insulin card', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'screens/BodyScreen.js'), 'utf8');
  const hub = src.slice(src.indexOf('function renderHubItems'), src.indexOf('function renderLabTile'));
  const iDuo = hub.indexOf('renderVaxTile()');
  const iIns = hub.indexOf('renderInsulinCard(');
  const iDose = hub.indexOf('renderDoseCard(');
  assert.ok(iDuo > 0 && iIns > iDuo && iDose > iIns, 'tiles, then the insulin card, then Dose no corpo');
  const card = src.slice(src.indexOf('function renderInsulinCard'), src.indexOf('function renderDoseCard'));
  assert.match(card, /FeatureIcon name="clipboard"/);
  assert.ok(!/droplet/.test(card), 'the clipboard icon, not the droplet');
  assert.match(card, /t\('ins_hub_title'\)/);
  assert.match(card, /insulinCardLine\(/);
  assert.match(card, /<Chevron/);
  assert.ok(!/glucose/i.test(card.replace(/insulinCardLine/g, '')), 'no glucose in the card drawing');
  assert.equal((hub.match(/renderInsulinCard\(/g) || []).length, 1, 'one card only');
});

// ── DI-25: the list ───────────────────────────────────────────────────────────────────────────
test('DI-25: day headers: Hoje / Ontem with the weekday and date, other days the weekday name and the date', () => {
  assert.equal(V.dayHeader('2026-12-11', NOW, t, 'pt'), 'Hoje · sex., 11 de dez.');
  assert.equal(V.dayHeader('2026-12-10', NOW, t, 'pt'), 'Ontem · qui., 10 de dez.');
  assert.equal(V.dayHeader('2026-12-09', NOW, t, 'pt'), 'Quarta-feira · 9 de dez.');
  assert.equal(V.dayHeader('2026-12-09', NOW, t, 'en'), 'Wednesday · Dec 9');
});

test('DI-25: a day in another year carries the year', () => {
  assert.match(V.dayHeader('2025-12-09', NOW, t, 'pt'), /2025/);
});

test('DI-25: the insulins line is "Humalog 6 U · Lantus 18 U", or the kind of the row when it has no insulin', () => {
  assert.equal(V.insulinLineOf(row(NOW, { doses: [dose('Humalog', 6), dose('Lantus', 18)] }), t, 'pt'), 'Humalog 6\u00A0U · Lantus 18\u00A0U');
  assert.equal(V.insulinLineOf(row(NOW, { doses: [dose('Humalog', 6.5)] }), t, 'pt'), 'Humalog 6,5\u00A0U');
  assert.equal(V.insulinLineOf(row(NOW, { doses: [dose('Humalog', 6.5)] }), t, 'en'), 'Humalog 6.5\u00A0U');
  assert.equal(V.insulinLineOf(row(NOW, { glucose: 58, unit: 'mg/dL' }), t, 'pt'), 'Glicemia');
  assert.equal(V.insulinLineOf(row(NOW, { kind: 'pressure', systolic: 128, diastolic: 82 }), t, 'pt'), 'Pressão arterial');
  assert.equal(V.insulinLineOf(row(NOW, { kind: 'other', otherName: 'Temperatura', otherValue: '36,8', otherUnit: '°C' }), t, 'pt'), 'Temperatura');
  assert.equal(V.insulinLineOf(row(NOW, { doses: [dose('Lantus', 20, 'mg')] }), t, 'pt'), 'Lantus 20\u00A0mg', 'an old row keeps its stored unit');
});

test('DM-11: pressure reads 128/82 mmHg with the remedy and the pulse on the support line; an other measure reads its typed value and unit', () => {
  const p = row(NOW, { kind: 'pressure', systolic: 128, diastolic: 82, pulse: 68, remedy: 'Losartana' });
  assert.equal(V.subLineOf(p, null, t, 'pt'), 'Losartana · pulso 68 bpm');
  assert.deepEqual(V.glucoseOf(p, 'pt'), { value: '128/82', unit: 'mmHg' });
  const o = row(NOW, { kind: 'other', otherName: 'Temperatura', otherValue: '36,8', otherUnit: '°C' });
  assert.equal(V.subLineOf(o, null, t, 'pt'), '');
  assert.deepEqual(V.glucoseOf(o, 'pt'), { value: '36,8', unit: '°C' });
  assert.deepEqual(V.deleteLines(p, t, 'pt'), ['Pressão arterial 128/82 mmHg · pulso 68 bpm', 'Losartana']);
  assert.equal(V.insulinLineOf(row(NOW, { note: 'x' }), t, 'pt'), 'Nota', 'a row left with only a note');
});

test('DI-25: meal and note go under the insulins, glucose goes right with its own unit', () => {
  const r = row(NOW, { doses: [dose('Humalog', 8)], meal: 'Jantar', note: 'Treino às 18h', glucose: 98, unit: 'mg/dL' });
  assert.equal(V.subLineOf(r), 'Jantar · Treino às 18h');
  assert.equal(V.subLineOf(row(NOW, { note: 'Suco' })), 'Suco');
  assert.equal(V.subLineOf(row(NOW)), '');
  assert.deepEqual(V.glucoseOf(r, 'pt'), { value: '98', unit: 'mg/dL' });
  assert.deepEqual(V.glucoseOf(row(NOW, { glucose: 5.6, unit: 'mmol/L' }), 'pt'), { value: '5,6', unit: 'mmol/L' });
  assert.equal(V.glucoseOf(row(NOW), 'pt'), null);
});

test('DI-25: the list is days newest first, each day its rows newest first', () => {
  const rows = [row(at(12, 11, 12, 48)), row(at(12, 11, 7, 42)), row(at(12, 10, 23, 10))];
  const days = V.listDays(rows, NOW, t, 'pt');
  assert.deepEqual(days.map((d) => d.header), ['Hoje · sex., 11 de dez.', 'Ontem · qui., 10 de dez.']);
  assert.equal(days[0].rows.length, 2);
});

test('DI-25 / DI-21: the list module reads no glucose (no band, range, average, colour, alert)', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'lib/insulinDiaryView.js'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  for (const w of ['average', 'mean', 'target', 'range', 'hypo', 'hyper', 'high', 'low', 'color', 'colour', 'alert', 'band']) {
    assert.ok(!new RegExp('\\b' + w + '\\b', 'i').test(code), w);
  }
});

// ── DI-26: delete and edit ────────────────────────────────────────────────────────────────────
test('DI-26: the delete sheet lists each dose, the glucose, the meal and the note, only what the row has', () => {
  const r = row(NOW, { doses: [dose('Humalog', 6), dose('Lantus', 18)], glucose: 112, unit: 'mg/dL', meal: 'Café da manhã', note: 'Treino' });
  assert.deepEqual(V.deleteLines(r, t, 'pt'), ['Humalog 6 U', 'Lantus 18 U', 'Glicemia 112 mg/dL', 'Refeição: Café da manhã', 'Nota: Treino']);
  assert.deepEqual(V.deleteLines(row(NOW, { glucose: 58, unit: 'mg/dL' }), t, 'pt'), ['Glicemia 58 mg/dL']);
});

test('DI-26: the edit starts from what is stored, typed back in the language decimal mark', () => {
  const r = row(NOW, { doses: [dose('Humalog', 6.5, 'U', 11), dose('Lantus', 18, 'U', 12)], glucose: 5.6, unit: 'mmol/L', meal: 'Jantar', note: 'x' });
  const d = V.editDraft(r, 'pt');
  assert.deepEqual(d.units, { 11: '6,5', 12: '18' });
  assert.equal(d.glucose, '5,6');
  assert.equal(d.unit, 'mmol/L');
  assert.equal(d.meal, 'Jantar');
  assert.equal(d.note, 'x');
});

test('DI-26: the edit plan: typed units, glucose, meal, note; Salvar needs units on every dose', () => {
  const r = row(NOW, { doses: [dose('Humalog', 6, 'U', 11)], glucose: 112, unit: 'mg/dL' });
  const ok = V.planEdit(r, { units: { 11: '7,5' }, glucose: '120', unit: 'mg/dL', meal: ' Almoço ', note: '' }, 'pt');
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.edits.doses, [{ id: 11, dose_amount: 7.5 }]);
  assert.deepEqual(ok.edits.entry, { glucose_value: 120, glucose_unit: 'mg/dL', meal: 'Almoço', note: null });
  assert.equal(V.planEdit(r, { units: { 11: '' }, glucose: '', unit: 'mg/dL', meal: '', note: '' }, 'pt').ok, false);
  assert.equal(V.planEdit(r, { units: { 11: '0' }, glucose: '', unit: 'mg/dL', meal: '', note: '' }, 'pt').ok, false);
  const clear = V.planEdit(r, { units: { 11: '6' }, glucose: '', unit: 'mg/dL', meal: '', note: '' }, 'pt');
  assert.equal(clear.ok, true);
  assert.equal(clear.edits.entry, null, 'nothing left in the entry');
});

test('DI-26: a glucose-only row needs a glucose number or something else to keep', () => {
  const r = row(NOW, { glucose: 58, unit: 'mg/dL', note: 'Suco' });
  assert.equal(V.planEdit(r, { units: {}, glucose: '', unit: 'mg/dL', meal: '', note: '' }, 'pt').ok, false, 'an empty row would be nothing');
  assert.equal(V.planEdit(r, { units: {}, glucose: '', unit: 'mg/dL', meal: '', note: 'Suco' }, 'pt').ok, true);
});

test('DI-26: the edit keeps the stored time (this edit does not move the entry)', () => {
  const r = row(NOW, { doses: [dose('Humalog', 6, 'U', 11)] });
  assert.equal(V.planEdit(r, { units: { 11: '6' }, glucose: '', unit: 'mg/dL', meal: '', note: 'a' }, 'pt').edits.atMs, undefined);
});

test('every string of the list and the card exists in the six languages', async () => {
  const { translations } = await import('../i18n/translations.js');
  for (const lang of ['en', 'es', 'pt', 'fr', 'de', 'it']) for (const k of Object.keys(PT)) assert.ok(translations[lang][k], lang + ' lacks ' + k);
});

// Pharmacometrics review of 1.3.3: a stored row never shows a guessed unit.
test('a stored glucose row with an unexpected unit shows no unit (list, delete sheet, edit draft, consultation sheet); writes stay validated', () => {
  const D = require('../lib/insulinDiary');
  const S = require('../lib/insulinSheet');
  const bad = row(NOW - 3600000, { glucose: 112, unit: 'xyz' });
  assert.deepEqual(V.glucoseOf(bad, 'pt'), { value: '112', unit: '' });
  assert.ok(!/mg\/dL|mmol/.test(V.deleteLines(bad, t, 'pt').join('|')), 'the delete sheet names no guessed unit');
  assert.equal(V.editDraft(bad, 'pt', 'mmol/L').unit, null, 'the edit starts with no unit chosen, never the default');
  const sheet = S.sheetRows({ rows: [bad], days: 7, nowMs: NOW, language: 'pt' });
  assert.equal(sheet.rows[0].unit, '');
  assert.equal(D.storedGlucoseUnit('mmol/L'), 'mmol/L');
  assert.equal(D.storedGlucoseUnit(null), '');
  assert.equal(D.glucoseUnitOf('xyz'), 'mg/dL', 'a WRITE is still validated to a known unit');
});
